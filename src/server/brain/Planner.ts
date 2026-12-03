import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { TaskStep, UserSettings } from '../../shared/types.ts';
import type { ModelProvider } from '../providers/ModelProvider.ts';
import type { ToolRegistry } from '../tools/ToolRegistry.ts';

interface RawPlannedStep {
  title: string;
  description: string;
  toolName: string;
  toolInputJson?: string;
  requiresApproval?: boolean;
}

interface RawPlanPayload {
  title: string;
  intentSummary: string;
  steps: RawPlannedStep[];
}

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
        required: ['title', 'description', 'toolName', 'toolInputJson'],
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
}

export class Planner {
  constructor(
    private readonly provider: ModelProvider,
    private readonly registry: ToolRegistry,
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
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to generate task plans.',
      );
    }

    const toolCatalog = this.registry.describeForPlanner();

    const prompt = [
      `Create a practical, minimal 2-to-5 step execution plan for the user's goal.`,
      `User Goal:\n"""${cleanGoal}"""`,
      `Registered Tools (ONLY use tool names from this exact list):\n${toolCatalog}`,
      [
        'Planning rules:',
        '1. Use ONLY tools from the Registered Tools list above. Never invent local OS, Windows, Gmail, Drive, or shell tools.',
        '2. If the user asks about something unavailable (e.g. local Windows files or Gmail), plan an honest step using `llm_analyze_synthesize` to explain the Phase 2 boundary and produce the best alternative template/plan they can use today.',
        '3. If the goal asks for a report, checklist, structured document, CSV, or JSON deliverable, include a `workspace_create_artifact` step.',
        '4. Only include `workspace_save_conversation` if saving the result to a conversation thread is clearly beneficial or requested; it always requires explicit confirmation.',
        '5. `toolInputJson` MUST be a valid JSON object string (e.g. `{"instruction":"..."}`).',
      ].join('\n'),
    ].join('\n\n');

    const { data, model } = await this.provider.generateJson<RawPlanPayload>({
      prompt,
      systemInstruction: `You are the Task Planner for ${settings.assistantName || 'JARVIS'}. Produce concise, verifiable, truthful plans.`,
      responseSchema: PLAN_SCHEMA,
      reasoningDepth: settings.reasoningDepth,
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

      const requiresApproval =
        toolDef.permissionLevel === 'explicit_confirmation' ||
        (toolDef.permissionLevel === 'approved_execution' &&
          (raw.requiresApproval === true || settings.approvalMode === 'strict'));

      return {
        id: `step_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        index: idx,
        title: (raw.title || `Step ${idx + 1}`).trim().slice(0, 90),
        description: (raw.description || '').trim().slice(0, 500),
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
    };
  }
}
