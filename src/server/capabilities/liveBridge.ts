import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Behavior,
  FunctionResponseScheduling,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import type { MemoryManager } from '../brain/MemoryManager.ts';
import { formatGeminiApiError, getStandardAi, isGeminiConfigured } from '../providers/geminiClients.ts';

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveWebSockets(
  httpServer: HttpServer,
  memoryManager: MemoryManager,
): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const rawUrl = req.url || '/';
    const url = new URL(rawUrl, 'http://localhost');
    const path = url.pathname;

    if (
      path !== '/ws/live-voice' &&
      path !== '/ws/live-translate' &&
      path !== '/ws/live-transcribe'
    ) {
      // Leave Vite HMR or other upgrade paths untouched
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      wss.emit('connection', clientWs, req);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const path = url.pathname;

    if (!isGeminiConfigured()) {
      safeSend(clientWs, {
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to use Live Audio.',
      });
      clientWs.close();
      return;
    }

    let liveSession: {
      sendRealtimeInput: (input: unknown) => void;
      sendToolResponse: (input: unknown) => void;
      close: () => void;
    } | null = null;
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    try {
      const ai = getStandardAi();

      if (path === '/ws/live-voice') {
        const extended = url.searchParams.get('mode') === 'extended';
        const voiceName = url.searchParams.get('voice') || 'Zephyr';
        const thinking = url.searchParams.get('thinking') || 'MEDIUM';

        const lookupMemoryTool: FunctionDeclaration = {
          name: 'lookupWorkspaceMemory',
          description:
            'Look up saved facts, user preferences, and project notes in the user workspace.',
          behavior: Behavior.NON_BLOCKING,
          parameters: {
            type: Type.OBJECT,
            properties: {
              topic: { type: Type.STRING, description: 'Topic or keyword to search in memory.' },
            },
            required: ['topic'],
          },
        };

        const getCurrentTimeTool: FunctionDeclaration = {
          name: 'getCurrentTime',
          description: 'Get the current UTC and server local date and time.',
          behavior: Behavior.NON_BLOCKING,
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        };

        const thinkingEnum =
          thinking === 'HIGH'
            ? ThinkingLevel.HIGH
            : thinking === 'LOW'
              ? ThinkingLevel.LOW
              : ThinkingLevel.MEDIUM;

        const config: Record<string, unknown> = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction:
            'You are JARVIS, an articulate personal AI voice assistant. Keep spoken answers crisp, helpful, and natural.',
        };

        if (extended) {
          // Extended thinking supports ThinkingConfig and requires Behavior.NON_BLOCKING tools
          config.thinkingConfig = { thinkingLevel: thinkingEnum };
          config.tools = [{ functionDeclarations: [lookupMemoryTool, getCurrentTimeTool] }];
        }

        const model = extended ? 'gemini-3.8-live-extended-thinking' : 'gemini-3.8-live';

        const session = await ai.live.connect({
          model,
          config: config as never,
          callbacks: {
            onmessage: async (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend(clientWs, { inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                safeSend(clientWs, { outputTranscript: content.outputTranscription.text });
              }
              if (content?.interrupted) {
                safeSend(clientWs, { interrupted: true });
              }
              if (content?.interactionStatus) {
                safeSend(clientWs, { interactionStatus: content.interactionStatus });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, { audio: part.inlineData.data });
                }
              }
              for (const call of message.toolCall?.functionCalls ?? []) {
                safeSend(clientWs, { toolCall: call.name });
                let resultPayload: Record<string, unknown> = { ok: true };
                if (call.name === 'lookupWorkspaceMemory') {
                  const topic = String((call.args as { topic?: string })?.topic || '').toLowerCase();
                  const mems = await memoryManager.getActiveMemories().catch(() => []);
                  const matched = mems
                    .filter(
                      (m) =>
                        !topic ||
                        m.title.toLowerCase().includes(topic) ||
                        m.content.toLowerCase().includes(topic),
                    )
                    .slice(0, 6)
                    .map((m) => ({ title: m.title, content: m.content }));
                  resultPayload = { memories: matched };
                } else if (call.name === 'getCurrentTime') {
                  resultPayload = { iso: new Date().toISOString() };
                }

                session.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: resultPayload,
                      scheduling: FunctionResponseScheduling.WHEN_IDLE,
                    },
                  ],
                });
              }
            },
            onerror: (err: unknown) => {
              safeSend(clientWs, { error: formatGeminiApiError(err, 'Live Voice') });
            },
            onclose: () => {
              safeSend(clientWs, { closed: true });
            },
          },
        });

        liveSession = session as unknown as typeof liveSession;
        safeSend(clientWs, { ready: true, model });
      } else if (path === '/ws/live-translate') {
        const targetLang = url.searchParams.get('targetLang') || 'es';
        // Strict constraint: NO systemInstruction, NO tools, NO text/video inputs on gemini-3.5-live-translate-preview
        const session = await ai.live.connect({
          model: 'gemini-3.5-live-translate-preview',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode: targetLang,
              echoTargetLanguage: false,
            },
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend(clientWs, { inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                safeSend(clientWs, { outputTranscript: content.outputTranscription.text });
              }
              if (content?.interrupted) {
                safeSend(clientWs, { interrupted: true });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, { audio: part.inlineData.data });
                }
              }
            },
            onerror: (err: unknown) => {
              safeSend(clientWs, { error: formatGeminiApiError(err, 'Live Translation') });
            },
            onclose: () => {
              safeSend(clientWs, { closed: true });
            },
          },
        });

        liveSession = session as unknown as typeof liveSession;
        safeSend(clientWs, { ready: true, model: 'gemini-3.5-live-translate-preview', targetLang });
      } else if (path === '/ws/live-transcribe') {
        const lang = url.searchParams.get('lang') || '';
        const session = await ai.live.connect({
          model: 'gemini-3.5-transcribe-live',
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: lang ? [lang] : [],
            },
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.interimInputTranscription?.text) {
                safeSend(clientWs, { interimTranscript: content.interimInputTranscription.text });
              }
              if (content?.inputTranscription?.text) {
                safeSend(clientWs, { finalTranscript: content.inputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.text) {
                  safeSend(clientWs, { finalTranscript: part.text });
                }
              }
            },
            onerror: (err: unknown) => {
              safeSend(clientWs, { error: formatGeminiApiError(err, 'Live Transcription') });
            },
            onclose: () => {
              safeSend(clientWs, { closed: true });
            },
          },
        });

        liveSession = session as unknown as typeof liveSession;
        safeSend(clientWs, { ready: true, model: 'gemini-3.5-transcribe-live' });
      }

      clientWs.on('message', (raw) => {
        if (!liveSession || closed) return;
        try {
          const parsed = JSON.parse(raw.toString()) as {
            audio?: string;
            text?: string;
          };
          if (parsed.audio) {
            liveSession.sendRealtimeInput({
              audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (parsed.text && path === '/ws/live-voice') {
            liveSession.sendRealtimeInput({ text: parsed.text });
          }
        } catch {
          // ignore malformed frames
        }
      });
    } catch (err) {
      safeSend(clientWs, { error: formatGeminiApiError(err, 'Live Session') });
      cleanup();
      clientWs.close();
    }
  });
}
