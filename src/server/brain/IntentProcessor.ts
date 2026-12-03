import { Type } from '@google/genai';
import type { IntentAnalysis, UserSettings } from '../../shared/types.ts';
import type { ModelProvider } from '../providers/ModelProvider.ts';

const INTENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      description: 'Either "conversation" or "task".',
    },
    confidence: {
      type: Type.NUMBER,
      description: 'Confidence score from 0.0 to 1.0.',
    },
    reason: {
      type: Type.STRING,
      description: 'Short plain-language explanation for the classification.',
    },
    suggestedTitle: {
      type: Type.STRING,
      description: 'Concise 3-7 word title if intent is "task".',
    },
  },
  required: ['intent', 'confidence', 'reason'],
};

export class IntentProcessor {
  constructor(private readonly provider: ModelProvider) {}

  async analyze(message: string, settings: UserSettings): Promise<IntentAnalysis> {
    const trimmed = message.trim();
    if (!trimmed) {
      return {
        intent: 'conversation',
        confidence: 1,
        reason: 'Empty message.',
      };
    }

    if (!this.provider.isConfigured()) {
      throw new Error(
        'No AI model provider is configured on the server. Add GEMINI_API_KEY (or another provider secret) in Settings > Secrets to analyze intent.',
      );
    }

    const prompt = [
      'Classify whether the user request is best handled as a direct "conversation" reply or as a structured multi-step "task" in the JARVIS Task Engine.',
      'Choose "task" when the user wants a multi-step deliverable, structured plan/report/artifact, inspecting saved workspace conversations, evaluating math/data, fetching and analyzing a public URL, or organizing work into verifiable steps.',
      'Choose "conversation" for simple Q&A, quick explanations, greetings, or casual brainstorming.',
      `User message:\n"""${trimmed.slice(0, 4000)}"""`,
    ].join('\n\n');

    const { data } = await this.provider.generateJson<{
      intent?: string;
      confidence?: number;
      reason?: string;
      suggestedTitle?: string;
    }>({
      prompt,
      systemInstruction: `You are the intent classifier for ${settings.assistantName || 'JARVIS'}.`,
      responseSchema: INTENT_SCHEMA,
      reasoningDepth: 'low',
      providerId: settings.preferredProvider,
      taskType: 'planning_verification',
    });

    const intent = data.intent === 'task' ? 'task' : 'conversation';
    const confidence =
      typeof data.confidence === 'number'
        ? Math.max(0, Math.min(1, data.confidence))
        : 0.75;

    return {
      intent,
      confidence,
      reason:
        typeof data.reason === 'string' && data.reason.trim()
          ? data.reason.trim()
          : 'Classified based on request complexity.',
      suggestedTitle:
        typeof data.suggestedTitle === 'string' && data.suggestedTitle.trim()
          ? data.suggestedTitle.trim().slice(0, 80)
          : undefined,
    };
  }
}
