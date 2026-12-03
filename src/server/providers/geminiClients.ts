import { GoogleGenAI } from '@google/genai';

function requireGeminiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to use Gemini features.',
    );
  }
  return key;
}

let cachedStandardKey = '';
let cachedStandardClient: GoogleGenAI | null = null;

let cachedBetaKey = '';
let cachedBetaClient: GoogleGenAI | null = null;

/**
 * Shared standard v1 GoogleGenAI client for Gemini 4/3 series, Live API,
 * Deep Research, Embeddings, Image Generation, Lyria Music, Omni Flash Video,
 * and Audio Transcription.
 */
export function getStandardAi(): GoogleGenAI {
  const key = requireGeminiKey();
  if (!cachedStandardClient || cachedStandardKey !== key) {
    cachedStandardKey = key;
    cachedStandardClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedStandardClient;
}

/**
 * Dedicated v1beta GoogleGenAI client required for Decisions API (`gemini-decision-1`),
 * Genie 4 Live Interactions (`models/genie-4`), and Speech TTS (`speechMetadata`/`speechConfig`).
 */
export function getBetaAi(): GoogleGenAI {
  const key = requireGeminiKey();
  if (!cachedBetaClient || cachedBetaKey !== key) {
    cachedBetaKey = key;
    cachedBetaClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedBetaClient;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function formatGeminiApiError(error: unknown, contextLabel: string): string {
  const raw = error instanceof Error ? error.message : String(error);
  const upper = raw.toUpperCase();
  if (upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return `${contextLabel} requires an enabled or paid Gemini API key for this model (403 PERMISSION_DENIED). Verify GEMINI_API_KEY in Settings > Secrets.`;
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return `${contextLabel} model is unavailable on the current API key or tier (404 NOT_FOUND).`;
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return `${contextLabel} hit a rate or quota limit (429 RESOURCE_EXHAUSTED). Please retry shortly.`;
  }
  return raw || `${contextLabel} failed.`;
}
