import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { SpecialistRole, TaskStep, UserSettings } from '../../shared/types.ts';
import { formatMemoriesContext, type ModelProvider } from '../providers/ModelProvider.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';
import type { ToolRegistry } from '../tools/ToolRegistry.ts';

interface RawPlannedStep {
  title: string;
  description: string;
  specialist?: string;
  toolName: string;
  toolInputJson?: string;
  requiresApproval?: boolean;
}

interface RawPlanPayload {
  title: string;
  intentSummary: string;
  steps: RawPlannedStep[];
}

const VALID_SPECIALISTS: SpecialistRole[] = [
  'Researcher',
  'Analyst',
  'Coder',
  'Writer',
  'Verifier',
  'Operator',
];

const PLAN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Concise 3-8 word title for the task.',
    },
    intentSummary: {
      type: Type.STRING,
      description: 'One-sentence summary of what the user wants to accomplish.',
    },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short imperative step title (3-7 words).',
          },
          description: {
            type: Type.STRING,
            description: 'Clear explanation of what this step does.',
          },
          specialist: {
            type: Type.STRING,
            description: 'Specialist role: Researcher, Analyst, Coder, Writer, Verifier, or Operator.',
          },
          toolName: {
            type: Type.STRING,
            description: 'Exact name of a registered tool from the available tool list.',
          },
          toolInputJson: {
            type: Type.STRING,
            description: 'Valid JSON string matching the tool input fields.',
          },
          requiresApproval: {
            type: Type.BOOLEAN,
            description: 'True if the user should approve before this step runs.',
          },
        },
        required: ['title', 'description', 'specialist', 'toolName', 'toolInputJson'],
      },
    },
  },
  required: ['title', 'intentSummary', 'steps'],
};

export interface GeneratedPlan {
  title: string;
  intentSummary: string;
  steps: TaskStep[];
  model: string;
  providerId: string;
}

export class Planner {
  constructor(
    private readonly provider: ModelProvider,
    private readonly registry: ToolRegistry,
    private readonly storage?: StorageAdapter,
  ) {}

  async createPlan(
    goal: string,
    settings: UserSettings,
    signal?: AbortSignal,
  ): Promise<GeneratedPlan> {
    const cleanGoal = goal.trim();
    if (!cleanGoal) {
      throw new Error('A task goal is required to create a plan.');
    }
    if (!this.provider.isConfigured()) {
      throw new Error(
        'No AI model provider is configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate task plans.',
      );
    }

    const toolCatalog = this.registry.describeForPlanner();
    const memories =
      settings.memoryEnabled && this.storage
        ? await this.storage.listMemories().catch(() => [])
        : [];
    const memoryContext = formatMemoriesContext(memories);

    const prompt = [
      `Create a practical, minimal 2-to-5 step execution plan for the user's goal, delegating each step to the right specialist agent role (Researcher, Analyst, Coder, Writer, Verifier, or Operator).`,
      `User Goal:\n"""${cleanGoal}"""`,
      memoryContext ? `Relevant Long-Term Memory:\n${memoryContext}` : '',
      `Registered Tools (ONLY use tool names from this exact list):\n${toolCatalog}`,
      [
        'Planning rules:',
        '1. Use ONLY tools from the Registered Tools list above. Never invent local Windows OS, Gmail, Drive, or shell tools.',
        '2. Assign the most appropriate specialist role to each step.',
        '3. If a custom `skill_*` matches the user goal, prefer invoking it.',
        '4. If the goal asks for a report, checklist, structured document, CSV, or JSON deliverable, include a `workspace_create_artifact` step.',
        '5. `toolInputJson` MUST be a valid JSON object string (e.g. `{"instruction":"..."}`).',
      ].join('\n'),
    ]
      .filter(Boolean)
      .join('\n\n');

    const { data, model, providerId } = await this.provider.generateJson<RawPlanPayload>({
      prompt,
      systemInstruction: `You are the Central Orchestrator & Task Planner for ${settings.assistantName || 'JARVIS'}. Produce concise, verifiable, truthful plans.`,
      responseSchema: PLAN_SCHEMA,
      reasoningDepth: settings.reasoningDepth,
      providerId: settings.preferredProvider,
      taskType: 'planning_verification',
      signal,
    });

    const rawSteps = Array.isArray(data.steps) ? data.steps.slice(0, 6) : [];
    if (rawSteps.length === 0) {
      throw new Error('Planner produced an empty step list.');
    }

    const steps: TaskStep[] = rawSteps.map((raw, idx) => {
      const requestedTool =
        typeof raw.toolName === 'string' && this.registry.has(raw.toolName)
          ? raw.toolName
          : 'llm_analyze_synthesize';
      const toolDef = this.registry.get(requestedTool)!;

      let parsedInput: Record<string, unknown> = {};
      if (typeof raw.toolInputJson === 'string' && raw.toolInputJson.trim()) {
        try {
          const obj = JSON.parse(raw.toolInputJson);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            parsedInput = obj as Record<string, unknown>;
          }
        } catch {
          parsedInput = {};
        }
      }

      if (
        requestedTool === 'llm_analyze_synthesize' &&
        typeof parsedInput.instruction !== 'string'
      ) {
        parsedInput.instruction = raw.description || raw.title;
      }

      const specialist: SpecialistRole = VALID_SPECIALISTS.includes(
        raw.specialist as SpecialistRole,
      )
        ? (raw.specialist as SpecialistRole)
        : requestedTool === 'web_fetch_url'
          ? 'Researcher'
          : requestedTool === 'code_math_evaluate'
            ? 'Coder'
            : requestedTool === 'workspace_create_artifact'
              ? 'Writer'
              : 'Analyst';

      const requiresApproval =
        toolDef.permissionLevel === 'explicit_confirmation' ||
        (toolDef.permissionLevel === 'approved_execution' &&
          (raw.requiresApproval === true || settings.approvalMode === 'strict'));

      return {
        id: `step_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        index: idx,
        title: (raw.title || `Step ${idx + 1}`).trim().slice(0, 90),
        description: (raw.description || '').trim().slice(0, 500),
        specialist,
        toolName: requestedTool,
        toolInput: parsedInput,
        permissionLevel: toolDef.permissionLevel,
        requiresApproval,
        status: 'pending',
      };
    });

    return {
      title: (data.title || cleanGoal.slice(0, 56)).trim().slice(0, 80),
      intentSummary: (data.intentSummary || cleanGoal).trim().slice(0, 280),
      steps,
      model,
      providerId,
    };
  }
}
