import { createHash } from 'node:crypto';
import type { MemoryItem } from '../../shared/types.ts';
import {
  formatGeminiApiError,
  getBetaAi,
  getStandardAi,
} from '../providers/geminiClients.ts';

// --- Embedding Cache (process memory) ---
const embeddingCache = new Map<string, number[]>();

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

async function computeSingleEmbedding(
  content:
    | string
    | { inlineData: { data: string; mimeType: string } },
): Promise<number[]> {
  const cacheKey =
    typeof content === 'string'
      ? `txt:${createHash('sha1').update(content).digest('hex')}`
      : `bin:${createHash('sha1').update(content.inlineData.mimeType + content.inlineData.data.slice(0, 2000)).digest('hex')}`;

  const hit = embeddingCache.get(cacheKey);
  if (hit) return hit;

  const ai = getStandardAi();
  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: [content],
  });
  const vec = res.embeddings?.[0]?.values ?? [];
  if (vec.length > 0) {
    if (embeddingCache.size > 400) {
      const firstKey = embeddingCache.keys().next().value;
      if (firstKey) embeddingCache.delete(firstKey);
    }
    embeddingCache.set(cacheKey, vec);
  }
  return vec;
}

// --- 1. Smart Semantic Search & Match (gemini-embedding-2) ---
export interface SemanticCandidate {
  id: string;
  kind: 'memory' | 'task' | 'conversation' | 'upload';
  title: string;
  subtitle?: string;
  text: string;
}

export interface SemanticMatchResult {
  id: string;
  kind: SemanticCandidate['kind'];
  title: string;
  subtitle?: string;
  excerpt: string;
  score: number;
}

export async function runSemanticSearch(params: {
  queryText?: string;
  queryMedia?: { data: string; mimeType: string };
  candidates: SemanticCandidate[];
  topK?: number;
}): Promise<{ matches: SemanticMatchResult[]; model: string }> {
  try {
    let queryContent: string | { inlineData: { data: string; mimeType: string } };
    if (params.queryMedia?.data) {
      queryContent = {
        inlineData: {
          data: params.queryMedia.data,
          mimeType: params.queryMedia.mimeType,
        },
      };
    } else if (params.queryText?.trim()) {
      queryContent = params.queryText.trim();
    } else {
      throw new Error('Provide a search query or upload an image/audio file to match.');
    }

    const queryVec = await computeSingleEmbedding(queryContent);
    if (queryVec.length === 0) {
      throw new Error('Embedding vector returned empty from gemini-embedding-2.');
    }

    const topCandidates = params.candidates.slice(0, 40);
    const scored: SemanticMatchResult[] = await Promise.all(
      topCandidates.map(async (item) => {
        const textToEmbed = `${item.title}\n${item.text}`.slice(0, 3500);
        const vec = await computeSingleEmbedding(textToEmbed);
        const score = cosineSimilarity(queryVec, vec);
        return {
          id: item.id,
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle,
          excerpt: item.text.slice(0, 260),
          score,
        };
      }),
    );

    scored.sort((a, b) => b.score - a.score);
    return {
      matches: scored.slice(0, params.topK ?? 12),
      model: 'gemini-embedding-2',
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Semantic Search (gemini-embedding-2)'));
  }
}

// --- 2. Analyze Docs & Files (gemini-4-hydrogen) ---
export async function analyzeDocumentWithGemini(params: {
  fileName: string;
  mimeType: string;
  base64Data?: string;
  url?: string;
  prompt: string;
  outputMode?: 'summary' | 'qa' | 'structured';
}): Promise<{ text: string; model: string }> {
  try {
    const ai = getStandardAi();
    const parts: Array<Record<string, unknown>> = [];

    if (params.base64Data) {
      const rawBytes = Buffer.from(params.base64Data, 'base64');
      if (rawBytes.byteLength > 15 * 1024 * 1024) {
        const blob = new Blob([rawBytes], { type: params.mimeType });
        const uploaded = await ai.files.upload({
          file: blob,
          config: {
            mimeType: params.mimeType,
            displayName: params.fileName,
          },
        });
        let fileState = uploaded.state;
        let attempts = 0;
        while (fileState === 'PROCESSING' && attempts < 20) {
          await new Promise((r) => setTimeout(r, 1500));
          const refreshed = await ai.files.get({ name: uploaded.name! });
          fileState = refreshed.state;
          attempts++;
        }
        parts.push({
          fileData: {
            fileUri: uploaded.uri,
            mimeType: params.mimeType,
          },
        });
      } else {
        parts.push({
          inlineData: {
            data: params.base64Data,
            mimeType: params.mimeType,
          },
        });
      }
    }

    const instruction =
      params.outputMode === 'structured'
        ? `${params.prompt}\n\nExtract key entities, metrics, dates, tables, and action items in a clean Markdown table plus a structured JSON summary block.`
        : params.outputMode === 'summary'
          ? `${params.prompt}\n\nProvide an executive summary, key findings, risks/gaps, and clear next steps.`
          : params.prompt;

    parts.push({
      text: params.url ? `${instruction}\n\nReference URL: ${params.url}` : instruction,
    });

    const config: Record<string, unknown> = {};
    if (params.url) {
      config.tools = [{ urlContext: {} }];
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts }] as never,
      config: config as never,
    });

    return {
      text: (response.text ?? '').trim() || 'No analysis returned.',
      model: 'gemini-4-hydrogen',
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Document & File Analysis'));
  }
}

// --- 3. Sort, Score & Decide — Decisions API (gemini-decision-1, v1beta) ---
export interface DecisionQuestionPayload {
  id: string;
  type: 'noul' | 'choice' | 'score';
  instructions: string;
  criteria?: Record<string, string> | string[];
}

export async function evaluateWithDecisionsApi(params: {
  inputText: string;
  inputMedia?: { data: string; mimeType: string; kind: 'image' | 'audio' | 'document' };
  questions: DecisionQuestionPayload[];
}) {
  try {
    const decisionsAi = getBetaAi();
    const inputBlocks: Array<Record<string, unknown>> = [];
    if (params.inputText.trim()) {
      inputBlocks.push({ type: 'text', text: params.inputText.trim() });
    }
    if (params.inputMedia?.data) {
      inputBlocks.push({
        type: params.inputMedia.kind,
        data: params.inputMedia.data,
        mime_type: params.inputMedia.mimeType,
      });
    }

    const questionsMap: Record<string, Record<string, unknown>> = {};
    for (const q of params.questions.slice(0, 20)) {
      if (q.type === 'noul') {
        questionsMap[q.id] = {
          type: 'noul',
          instructions: q.instructions,
          ...(q.criteria && !Array.isArray(q.criteria) ? { criteria: q.criteria } : {}),
        };
      } else if (q.type === 'choice') {
        questionsMap[q.id] = {
          type: 'choice',
          instructions: q.instructions,
          criteria:
            q.criteria && !Array.isArray(q.criteria)
              ? q.criteria
              : { approve: 'Yes / Strong fit', review: 'Needs review', reject: 'No / Poor fit' },
        };
      } else {
        questionsMap[q.id] = {
          type: 'score',
          instructions: q.instructions,
          criteria:
            Array.isArray(q.criteria) && q.criteria.length >= 2
              ? q.criteria
              : ['Poor', 'Fair', 'Good', 'Excellent'],
        };
      }
    }

    const res = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: inputBlocks.length === 1 && !params.inputMedia ? params.inputText.trim() : (inputBlocks as never),
      questions: questionsMap as never,
    });

    return {
      model: 'gemini-decision-1',
      answers: res.answers ?? {},
      usage: res.usage,
      promptFeedback: res.prompt_feedback,
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Decisions API (gemini-decision-1)'));
  }
}

// --- 4. Deep Research Agent (deep-research-preview-04-2026) ---
export interface DeepResearchSnapshot {
  interactionId: string;
  status: string;
  reportText: string;
  thoughts: string[];
  images: { mimeType: string; dataUrl: string }[];
  isPlan: boolean;
  error?: string;
}

function extractInteractionSnapshot(
  interaction: {
    id: string;
    status?: string;
    error?: unknown;
    steps?: Array<{
      type?: string;
      thought?: string;
      content?: Array<{ type?: string; text?: string; data?: string; mime_type?: string }>;
    }>;
  },
  isPlan: boolean,
): DeepResearchSnapshot {
  let reportText = '';
  const thoughts: string[] = [];
  const images: { mimeType: string; dataUrl: string }[] = [];

  for (const step of interaction.steps ?? []) {
    if (step.type === 'thought' && step.thought) {
      thoughts.push(step.thought);
    }
    if (step.type === 'model_output') {
      for (const item of step.content ?? []) {
        if (item.type === 'text' && item.text) {
          reportText += (reportText ? '\n\n' : '') + item.text;
        } else if (item.type === 'image' && item.data) {
          const mimeType = item.mime_type || 'image/png';
          images.push({
            mimeType,
            dataUrl: `data:${mimeType};base64,${item.data}`,
          });
        }
      }
    }
  }

  return {
    interactionId: interaction.id,
    status: interaction.status ?? 'in_progress',
    reportText,
    thoughts,
    images,
    isPlan,
    error:
      typeof interaction.error === 'string'
        ? interaction.error
        : interaction.error
          ? JSON.stringify(interaction.error)
          : undefined,
  };
}

export async function startDeepResearchTask(params: {
  input: string;
  collaborativePlanning?: boolean;
  visualization?: boolean;
  previousInteractionId?: string;
  toolScope?: 'all' | 'google_search' | 'url_context' | 'code_execution';
}): Promise<DeepResearchSnapshot> {
  try {
    const ai = getStandardAi();
    const agentConfig: Record<string, unknown> = {
      type: 'deep-research',
      thinking_summaries: 'auto',
      ...(params.collaborativePlanning !== undefined
        ? { collaborative_planning: params.collaborativePlanning }
        : {}),
      ...(params.visualization ? { visualization: 'auto' } : {}),
    };

    const tools =
      params.toolScope && params.toolScope !== 'all'
        ? [{ type: params.toolScope }]
        : undefined;

    const interaction = await ai.interactions.create({
      agent: 'deep-research-preview-04-2026',
      input: params.input,
      agent_config: agentConfig as never,
      ...(params.previousInteractionId
        ? { previous_interaction_id: params.previousInteractionId }
        : {}),
      ...(tools ? { tools: tools as never } : {}),
      background: true,
    });

    return extractInteractionSnapshot(
      interaction as never,
      Boolean(params.collaborativePlanning),
    );
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Deep Research Agent'));
  }
}

export async function pollDeepResearchTask(
  interactionId: string,
  isPlan = false,
): Promise<DeepResearchSnapshot> {
  try {
    const ai = getStandardAi();
    const interaction = await ai.interactions.get(interactionId);
    return extractInteractionSnapshot(interaction as never, isPlan);
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Deep Research Poll'));
  }
}

// --- 5. Generate & Edit Images (gemini-3.1-flash-lite-image & gemini-nano-banana-2.1) ---
export async function generateOrEditStudioImage(params: {
  prompt: string;
  model?: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1';
  aspectRatio?: string;
  imageSize?: '1K' | '2K' | '4K';
  useGoogleSearch?: boolean;
  useImageSearch?: boolean;
  referenceImage?: { data: string; mimeType: string };
}): Promise<{ imageDataUrl: string; text: string; model: string }> {
  const nonStandardRatio =
    params.aspectRatio && ['1:4', '1:8', '4:1', '8:1'].includes(params.aspectRatio);
  const chosenModel =
    params.model === 'gemini-nano-banana-2.1' ||
    params.imageSize === '2K' ||
    params.imageSize === '4K' ||
    params.useGoogleSearch ||
    params.useImageSearch ||
    nonStandardRatio
      ? 'gemini-nano-banana-2.1'
      : 'gemini-3.1-flash-lite-image';

  try {
    const ai = getStandardAi();
    const parts: Array<Record<string, unknown>> = [];
    if (params.referenceImage?.data) {
      parts.push({
        inlineData: {
          data: params.referenceImage.data,
          mimeType: params.referenceImage.mimeType,
        },
      });
    }
    parts.push({ text: params.prompt });

    const imageConfig: Record<string, unknown> = {
      aspectRatio: params.aspectRatio || '1:1',
    };
    if (chosenModel === 'gemini-nano-banana-2.1' && params.imageSize) {
      imageConfig.imageSize = params.imageSize;
    }

    const config: Record<string, unknown> = { imageConfig };
    if (chosenModel === 'gemini-nano-banana-2.1' && (params.useGoogleSearch || params.useImageSearch)) {
      config.tools = [
        {
          googleSearch: {
            searchTypes: {
              ...(params.useGoogleSearch ? { webSearch: {} } : {}),
              ...(params.useImageSearch ? { imageSearch: {} } : {}),
            },
          },
        },
      ];
    }

    const response = await ai.models.generateContent({
      model: chosenModel,
      contents: { parts } as never,
      config: config as never,
    });

    let imageDataUrl = '';
    let text = '';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data && !imageDataUrl) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        text += (text ? '\n' : '') + part.text;
      }
    }

    if (!imageDataUrl) {
      throw new Error(text || 'The image model returned no image output.');
    }

    return { imageDataUrl, text, model: chosenModel };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, `Image Generation (${chosenModel})`));
  }
}

// --- 6. Generate Music (lyria-3-clip-preview & lyria-3-pro-preview) ---
export async function generateStudioMusic(params: {
  prompt: string;
  model?: 'lyria-3-clip-preview' | 'lyria-3-pro-preview';
  referenceImage?: { data: string; mimeType: string };
}): Promise<{ audioDataUrl: string; lyrics: string; model: string }> {
  const targetModel =
    params.model === 'lyria-3-pro-preview' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
  try {
    const ai = getStandardAi();
    const contents = params.referenceImage?.data
      ? {
          parts: [
            { text: params.prompt },
            {
              inlineData: {
                data: params.referenceImage.data,
                mimeType: params.referenceImage.mimeType,
              },
            },
          ],
        }
      : params.prompt;

    // Intentionally omit responseModalities so both MP3 audio + lyrics stream
    const response = await ai.models.generateContentStream({
      model: targetModel,
      contents: contents as never,
    });

    const audioChunks: Buffer[] = [];
    let lyrics = '';
    let mimeType = 'audio/mpeg';

    for await (const chunk of response) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (!parts) continue;
      for (const part of parts) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
        }
        if (part.text) {
          lyrics += part.text;
        }
      }
    }

    if (audioChunks.length === 0) {
      throw new Error('Lyria returned no audio stream chunks.');
    }

    const audioBase64 = Buffer.concat(audioChunks).toString('base64');
    return {
      audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
      lyrics: lyrics.trim(),
      model: targetModel,
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, `Music Generation (${targetModel})`));
  }
}

// --- 7. Text-to-Video & Image-to-Video (gemini-omni-1.2-flash) ---
export async function generateOrAnimateStudioVideo(params: {
  prompt: string;
  aspectRatio?: '16:9' | '9:16';
  duration?: string;
  resolution?: '360p' | '720p' | '1080p';
  referenceImage?: { data: string; mimeType: string };
}): Promise<{ videoDataUrl: string; model: string }> {
  try {
    const ai = getStandardAi();
    const input = params.referenceImage?.data
      ? [
          {
            type: 'image',
            mime_type: params.referenceImage.mimeType,
            data: params.referenceImage.data,
          },
          {
            type: 'text',
            text: params.prompt,
          },
        ]
      : params.prompt;

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: input as never,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: params.aspectRatio === '9:16' ? '9:16' : '16:9',
          duration: params.duration || '8s',
          resolution: params.resolution || '720p',
        } as never,
      },
      { timeout: 300000 },
    );

    const videoPart = interaction.output_video;
    if (!videoPart?.data) {
      throw new Error('Video generation completed without returning video bytes.');
    }
    const mimeType = videoPart.mime_type || 'video/mp4';
    return {
      videoDataUrl: `data:${mimeType};base64,${videoPart.data}`,
      model: 'gemini-omni-1.2-flash',
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Video Generation (gemini-omni-1.2-flash)'));
  }
}

// --- 8. Transcribe Audio (gemini-3.5-transcribe) ---
export async function transcribeStudioAudio(params: {
  base64Data: string;
  mimeType: string;
  prompt?: string;
}): Promise<{ text: string; model: string }> {
  try {
    const ai = getStandardAi();
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
          {
            text:
              params.prompt?.trim() ||
              'Transcribe this audio accurately with clean punctuation and speaker turns where clear.',
          },
        ],
      },
    });
    return {
      text: (response.text ?? '').trim(),
      model: 'gemini-3.5-transcribe',
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Audio Transcription (gemini-3.5-transcribe)'));
  }
}

// --- 9. Speech Synthesis / TTS (gemini-3.8-flash-lite-tts & gemini-3.8-flash-tts on v1beta) ---
export async function synthesizeStudioSpeech(params: {
  text: string;
  voiceName?: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  style?: string;
  model?: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
}): Promise<{ audioDataUrl: string; model: string }> {
  const targetModel =
    params.model === 'gemini-3.8-flash-tts' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
  try {
    const ttsAi = getBetaAi();
    const response = await ttsAi.models.generateContent({
      model: targetModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: params.text.slice(0, 3500),
              ...(params.style?.trim()
                ? { speechMetadata: { style: params.style.trim() } }
                : {}),
            },
          ],
        },
      ] as never,
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceName || 'Zephyr',
            },
          },
        },
      } as never,
    });

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('TTS returned no audio data.');
    }

    return {
      audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
      model: targetModel,
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, `Speech Generation (${targetModel})`));
  }
}

// --- 10. Genie 4 Ephemeral Session Token Mint (v1beta) ---
export async function createGenieWorldSession(): Promise<{
  interactionId: string;
  authToken: string;
}> {
  try {
    const genieAi = getBetaAi();
    const interaction = await genieAi.interactions.create({
      model: 'models/genie-4',
      api_version: 'v1beta',
    });
    const tokenResp = await genieAi.interactions.authTokens.create(
      interaction.id,
      { api_version: 'v1beta' },
    );
    if (!tokenResp.auth_token) {
      throw new Error('Genie 4 did not return an ephemeral auth token.');
    }
    return {
      interactionId: interaction.id,
      authToken: tokenResp.auth_token,
    };
  } catch (err) {
    throw new Error(formatGeminiApiError(err, 'Genie 4 Playable Worlds (models/genie-4)'));
  }
}

export function memoriesToSemanticCandidates(memories: MemoryItem[]): SemanticCandidate[] {
  return memories.map((m) => ({
    id: m.id,
    kind: 'memory',
    title: m.title,
    subtitle: `${m.category} memory`,
    text: m.content,
  }));
}
