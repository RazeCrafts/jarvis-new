import { Type } from '@google/genai';
import type {
  TaskRecord,
  TaskVerificationResult,
  UserSettings,
} from '../../shared/types.ts';
import type { ModelProvider } from '../providers/ModelProvider.ts';

const VERIFY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    passed: {
      type: Type.BOOLEAN,
      description: 'True only if the task outputs genuinely satisfy the user goal.',
    },
    summary: {
      type: Type.STRING,
      description: 'Concise verification assessment.',
    },
    finalAnswer: {
      type: Type.STRING,
      description: 'Clear, complete markdown summary of the final verified result for the user.',
    },
  },
  required: ['passed', 'summary', 'finalAnswer'],
};

export class VerificationService {
  constructor(private readonly provider: ModelProvider) {}

  async verifyTask(
    task: TaskRecord,
    settings: UserSettings,
    signal?: AbortSignal,
  ): Promise<{ verification: TaskVerificationResult; finalSummary: string }> {
    const checks: TaskVerificationResult['checks'] = [];

    const failedSteps = task.steps.filter((s) => s.status === 'failed');
    const completedSteps = task.steps.filter((s) => s.status === 'completed');
    const allCompleted =
      task.steps.length > 0 && completedSteps.length === task.steps.length;

    checks.push({
      label: 'All planned steps completed without errors',
      passed: allCompleted && failedSteps.length === 0,
      detail: `${completedSteps.length}/${task.steps.length} completed`,
    });

    const nonEmptyOutputs = completedSteps.every(
      (s) => typeof s.output === 'string' && s.output.trim().length > 0,
    );
    checks.push({
      label: 'Every completed step produced verifiable output',
      passed: nonEmptyOutputs,
    });

    const artifactSteps = task.steps.filter(
      (s) => s.toolName === 'workspace_create_artifact',
    );
    if (artifactSteps.length > 0) {
      const hasValidArtifacts =
        task.artifacts.length >= artifactSteps.length &&
        task.artifacts.every((a) => a.content.trim().length > 0);
      checks.push({
        label: 'Generated deliverable artifacts are non-empty',
        passed: hasValidArtifacts,
        detail: `${task.artifacts.length} artifact(s) recorded`,
      });
    }

    const structuralPassed = checks.every((c) => c.passed);
    if (!structuralPassed) {
      return {
        verification: {
          passed: false,
          summary: 'Structural verification failed: one or more steps did not complete cleanly.',
          checkedAt: new Date().toISOString(),
          checks,
        },
        finalSummary:
          'Task execution did not pass structural verification. Inspect step outputs and logs for details.',
      };
    }

    const evidence = task.steps
      .map(
        (s, idx) =>
          `Step ${idx + 1}: ${s.title} (${s.toolName})\nOutput:\n${(s.output ?? '').slice(0, 3500)}`,
      )
      .join('\n\n');

    const artifactNote =
      task.artifacts.length > 0
        ? `Generated artifacts: ${task.artifacts.map((a) => `${a.filename} (${a.content.length} chars)`).join(', ')}`
        : 'No file artifacts generated.';

    const { data } = await this.provider.generateJson<{
      passed: boolean;
      summary: string;
      finalAnswer: string;
    }>({
      prompt: [
        `Verify whether the executed steps genuinely fulfill the user's original goal.`,
        `User Goal: ${task.goal}`,
        artifactNote,
        `Executed Step Outputs:\n${evidence}`,
        'Provide a concise verification assessment (`passed` and `summary`), and write `finalAnswer` as a clean, truthful Markdown response summarizing the verified outcome for the user.',
      ].join('\n\n'),
      systemInstruction: `You are the Verification Agent for ${settings.assistantName || 'JARVIS'}. Never mark a task passed if outputs are incomplete or fabricated.`,
      responseSchema: VERIFY_SCHEMA,
      reasoningDepth: 'medium',
      providerId: settings.preferredProvider,
      taskType: 'planning_verification',
      signal,
    });

    checks.push({
      label: 'Goal-outcome verification against user request',
      passed: Boolean(data.passed),
      detail: data.summary,
    });

    const overallPassed = checks.every((c) => c.passed);

    return {
      verification: {
        passed: overallPassed,
        summary: data.summary || (overallPassed ? 'All checks passed.' : 'Verification flagged issues.'),
        checkedAt: new Date().toISOString(),
        checks,
      },
      finalSummary:
        data.finalAnswer?.trim() ||
        task.steps[task.steps.length - 1]?.output ||
        'Task completed.',
    };
  }
}
