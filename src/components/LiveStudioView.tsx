import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Languages,
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Upload,
  Volume2,
  Waves,
} from 'lucide-react';
import { jarvisApi } from '../client/api';
import {
  fileToBase64Payload,
  PcmStreamPlayer,
  startPcmMicCapture,
  type MicCaptureController,
} from '../client/audio';

type LiveTab = 'voice' | 'translate' | 'transcribe' | 'tts';

interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
}

const TARGET_LANGUAGES = [
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh', label: 'Mandarin Chinese' },
  { code: 'hi', label: 'Hindi' },
  { code: 'te', label: 'Telugu' },
  { code: 'ar', label: 'Arabic' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'it', label: 'Italian' },
];

const VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'] as const;

export function LiveStudioView() {
  const [tab, setTab] = useState<LiveTab>('voice');

  // Shared live session refs
  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicCaptureController | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);

  // Voice Live state
  const [voiceConnected, setVoiceConnected] = useState(false);
  const [voiceConnecting, setVoiceConnecting] = useState(false);
  const [voiceExtended, setVoiceExtended] = useState(false);
  const [thinkingLevel, setThinkingLevel] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [voiceName, setVoiceName] = useState<(typeof VOICES)[number]>('Zephyr');
  const [voiceToolNotice, setVoiceToolNotice] = useState<string | null>(null);
  const [voiceTextTurn, setVoiceTextTurn] = useState('');
  const [voiceLogs, setVoiceLogs] = useState<TranscriptEntry[]>([]);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Live Translate state
  const [translateConnected, setTranslateConnected] = useState(false);
  const [translateConnecting, setTranslateConnecting] = useState(false);
  const [targetLang, setTargetLang] = useState('es');
  const [translateLogs, setTranslateLogs] = useState<TranscriptEntry[]>([]);
  const [translateError, setTranslateError] = useState<string | null>(null);

  // Live & File Transcribe state
  const [liveTranscribeActive, setLiveTranscribeActive] = useState(false);
  const [liveTranscribeConnecting, setLiveTranscribeConnecting] = useState(false);
  const [transcribeLang, setTranscribeLang] = useState('');
  const [interimText, setInterimText] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [transcribeBusy, setTranscribeBusy] = useState(false);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);

  // Recorder for batch transcribe
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const [isRecordingClip, setIsRecordingClip] = useState(false);

  // Neural TTS state
  const [ttsText, setTtsText] = useState(
    'Good evening. All studio workspaces are online and ready for your instructions.',
  );
  const [ttsModel, setTtsModel] = useState<'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts'>(
    'gemini-3.8-flash-lite-tts',
  );
  const [ttsVoice, setTtsVoice] = useState<(typeof VOICES)[number]>('Zephyr');
  const [ttsStyle, setTtsStyle] = useState('warm, poised, and crisp');
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const stopAllLiveSockets = () => {
    try {
      micRef.current?.stop();
    } catch {
      // ignore
    }
    micRef.current = null;
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    try {
      playerRef.current?.flush();
    } catch {
      // ignore
    }
    setVoiceConnected(false);
    setVoiceConnecting(false);
    setTranslateConnected(false);
    setTranslateConnecting(false);
    setLiveTranscribeActive(false);
    setLiveTranscribeConnecting(false);
  };

  useEffect(() => {
    return () => {
      stopAllLiveSockets();
      playerRef.current?.close();
      playerRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const switchTab = (next: LiveTab) => {
    if (next !== tab) {
      stopAllLiveSockets();
      setTab(next);
    }
  };

  const wsUrl = (pathWithQuery: string) => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${pathWithQuery}`;
  };

  // --- Voice Live Session ---
  const startVoiceSession = async () => {
    stopAllLiveSockets();
    setVoiceError(null);
    setVoiceToolNotice(null);
    setVoiceConnecting(true);

    if (!playerRef.current) {
      playerRef.current = new PcmStreamPlayer();
    }

    try {
      const qs = new URLSearchParams({
        mode: voiceExtended ? 'extended' : 'standard',
        voice: voiceName,
        thinking: thinkingLevel,
      });
      const ws = new WebSocket(wsUrl(`/ws/live-voice?${qs.toString()}`));
      wsRef.current = ws;

      ws.onmessage = async (evt) => {
        const msg = JSON.parse(evt.data as string) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          toolCall?: string;
          error?: string;
          closed?: boolean;
        };

        if (msg.error) {
          setVoiceError(msg.error);
          stopAllLiveSockets();
          return;
        }

        if (msg.ready) {
          setVoiceConnecting(false);
          setVoiceConnected(true);
          try {
            const mic = await startPcmMicCapture((pcm) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ audio: pcm }));
              }
            });
            micRef.current = mic;
          } catch (err) {
            setVoiceError(err instanceof Error ? err.message : 'Microphone access failed.');
            stopAllLiveSockets();
          }
          return;
        }

        if (msg.interrupted) {
          playerRef.current?.flush();
        }
        if (msg.audio) {
          playerRef.current?.enqueueBase64Pcm(msg.audio);
        }
        if (msg.toolCall) {
          setVoiceToolNotice(`Running tool: ${msg.toolCall}`);
          setTimeout(() => setVoiceToolNotice(null), 3200);
        }
        if (msg.inputTranscript) {
          setVoiceLogs((prev) => [
            ...prev.slice(-30),
            {
              id: `u-${Date.now()}-${Math.random()}`,
              role: 'user',
              text: msg.inputTranscript!,
              timestamp: new Date().toLocaleTimeString(),
            },
          ]);
        }
        if (msg.outputTranscript) {
          setVoiceLogs((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant') {
              return [
                ...prev.slice(0, -1),
                { ...last, text: `${last.text}${msg.outputTranscript}` },
              ];
            }
            return [
              ...prev.slice(-30),
              {
                id: `a-${Date.now()}-${Math.random()}`,
                role: 'assistant',
                text: msg.outputTranscript!,
                timestamp: new Date().toLocaleTimeString(),
              },
            ];
          });
        }
        if (msg.closed) {
          stopAllLiveSockets();
        }
      };

      ws.onerror = () => {
        setVoiceError('Live Voice WebSocket connection encountered an error.');
        stopAllLiveSockets();
      };

      ws.onclose = () => {
        setVoiceConnected(false);
        setVoiceConnecting(false);
      };
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Unable to start Live Voice.');
      stopAllLiveSockets();
    }
  };

  const sendVoiceTextTurn = () => {
    const trimmed = voiceTextTurn.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: trimmed }));
    setVoiceLogs((prev) => [
      ...prev.slice(-30),
      {
        id: `ut-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);
    setVoiceTextTurn('');
  };

  // --- Live Translate Session ---
  const startTranslateSession = () => {
    stopAllLiveSockets();
    setTranslateError(null);
    setTranslateConnecting(true);
    if (!playerRef.current) {
      playerRef.current = new PcmStreamPlayer();
    }

    const qs = new URLSearchParams({ targetLang });
    const ws = new WebSocket(wsUrl(`/ws/live-translate?${qs.toString()}`));
    wsRef.current = ws;

    ws.onmessage = async (evt) => {
      const msg = JSON.parse(evt.data as string) as {
        ready?: boolean;
        audio?: string;
        inputTranscript?: string;
        outputTranscript?: string;
        interrupted?: boolean;
        error?: string;
        closed?: boolean;
      };
      if (msg.error) {
        setTranslateError(msg.error);
        stopAllLiveSockets();
        return;
      }
      if (msg.ready) {
        setTranslateConnecting(false);
        setTranslateConnected(true);
        try {
          micRef.current = await startPcmMicCapture((pcm) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ audio: pcm }));
            }
          });
        } catch (err) {
          setTranslateError(err instanceof Error ? err.message : 'Microphone access failed.');
          stopAllLiveSockets();
        }
        return;
      }
      if (msg.interrupted) playerRef.current?.flush();
      if (msg.audio) playerRef.current?.enqueueBase64Pcm(msg.audio);
      if (msg.inputTranscript) {
        setTranslateLogs((prev) => [
          ...prev.slice(-30),
          {
            id: `src-${Date.now()}-${Math.random()}`,
            role: 'user',
            text: msg.inputTranscript!,
            timestamp: new Date().toLocaleTimeString(),
          },
        ]);
      }
      if (msg.outputTranscript) {
        setTranslateLogs((prev) => [
          ...prev.slice(-30),
          {
            id: `tr-${Date.now()}-${Math.random()}`,
            role: 'assistant',
            text: msg.outputTranscript!,
            timestamp: new Date().toLocaleTimeString(),
          },
        ]);
      }
      if (msg.closed) stopAllLiveSockets();
    };

    ws.onerror = () => {
      setTranslateError('Live Translation connection error.');
      stopAllLiveSockets();
    };
  };

  // --- Live Transcribe Session ---
  const startLiveTranscribeSession = () => {
    stopAllLiveSockets();
    setTranscribeError(null);
    setLiveTranscribeConnecting(true);

    const qs = new URLSearchParams();
    if (transcribeLang.trim()) qs.set('lang', transcribeLang.trim());
    const ws = new WebSocket(wsUrl(`/ws/live-transcribe?${qs.toString()}`));
    wsRef.current = ws;

    ws.onmessage = async (evt) => {
      const msg = JSON.parse(evt.data as string) as {
        ready?: boolean;
        interimTranscript?: string;
        finalTranscript?: string;
        error?: string;
        closed?: boolean;
      };
      if (msg.error) {
        setTranscribeError(msg.error);
        stopAllLiveSockets();
        return;
      }
      if (msg.ready) {
        setLiveTranscribeConnecting(false);
        setLiveTranscribeActive(true);
        try {
          micRef.current = await startPcmMicCapture((pcm) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ audio: pcm }));
            }
          });
        } catch (err) {
          setTranscribeError(err instanceof Error ? err.message : 'Microphone access failed.');
          stopAllLiveSockets();
        }
        return;
      }
      if (msg.interimTranscript) {
        setInterimText(msg.interimTranscript);
      }
      if (msg.finalTranscript) {
        setInterimText('');
        setFinalTranscript((prev) => (prev ? `${prev} ${msg.finalTranscript}` : msg.finalTranscript!));
      }
      if (msg.closed) stopAllLiveSockets();
    };

    ws.onerror = () => {
      setTranscribeError('Live transcription connection failed.');
      stopAllLiveSockets();
    };
  };

  const handleUploadAudioFile = async (file: File) => {
    setTranscribeError(null);
    setTranscribeBusy(true);
    try {
      const payload = await fileToBase64Payload(file);
      const res = await jarvisApi.transcribeAudio({
        base64Data: payload.base64,
        mimeType: payload.mimeType,
      });
      setFinalTranscript((prev) => (prev ? `${prev}\n\n${res.text}` : res.text));
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setTranscribeBusy(false);
    }
  };

  const toggleClipRecorder = async () => {
    if (isRecordingClip && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingClip(false);
      return;
    }
    setTranscribeError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], 'recording.webm', { type: blob.type });
        await handleUploadAudioFile(file);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingClip(true);
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Unable to record microphone.');
    }
  };

  const handleSynthesizeTts = async () => {
    if (!ttsText.trim() || ttsBusy) return;
    setTtsError(null);
    setTtsBusy(true);
    try {
      const res = await jarvisApi.synthesizeSpeech({
        text: ttsText.trim(),
        voiceName: ttsVoice,
        style: ttsStyle.trim() || undefined,
        model: ttsModel,
      });
      setTtsAudioUrl(res.audioDataUrl);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Speech synthesis failed.');
    } finally {
      setTtsBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Live Voice, Translation & Audio Studio
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Real-time bidirectional voice conversations, live speech translation, audio transcription,
              and studio neural speech synthesis.
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] self-start">
            <button
              type="button"
              onClick={() => switchTab('voice')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'voice'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Voice Live</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('translate')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'translate'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              <span>Translate</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('transcribe')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'transcribe'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <AudioLines className="w-3.5 h-3.5" />
              <span>Transcribe</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('tts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'tts'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Neural TTS</span>
            </button>
          </div>
        </div>

        {/* 1. VOICE LIVE TAB */}
        {tab === 'voice' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs text-[var(--text-secondary)] flex items-center gap-2">
                    <span>Model</span>
                    <select
                      value={voiceExtended ? 'extended' : 'standard'}
                      disabled={voiceConnected || voiceConnecting}
                      onChange={(e) => setVoiceExtended(e.target.value === 'extended')}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                    >
                      <option value="standard">gemini-3.8-live (Ultra-low latency)</option>
                      <option value="extended">
                        gemini-3.8-live-extended-thinking (Reasoning + Tools)
                      </option>
                    </select>
                  </label>

                  <label className="text-xs text-[var(--text-secondary)] flex items-center gap-2">
                    <span>Voice</span>
                    <select
                      value={voiceName}
                      disabled={voiceConnected || voiceConnecting}
                      onChange={(e) => setVoiceName(e.target.value as (typeof VOICES)[number])}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                    >
                      {VOICES.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>

                  {voiceExtended && (
                    <label className="text-xs text-[var(--text-secondary)] flex items-center gap-2">
                      <span>Thinking</span>
                      <select
                        value={thinkingLevel}
                        disabled={voiceConnected || voiceConnecting}
                        onChange={(e) =>
                          setThinkingLevel(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                      </select>
                    </label>
                  )}
                </div>

                {voiceConnected || voiceConnecting ? (
                  <button
                    type="button"
                    onClick={stopAllLiveSockets}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{voiceConnecting ? 'Connecting...' : 'End Live Session'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startVoiceSession()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Start Voice Session</span>
                  </button>
                )}
              </div>

              {voiceToolNotice && (
                <div className="px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs text-[var(--text-primary)]">
                  {voiceToolNotice}
                </div>
              )}

              {voiceError && (
                <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                  {voiceError}
                </div>
              )}

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4 min-h-[220px] max-h-[360px] overflow-y-auto space-y-3">
                {voiceLogs.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] text-center py-12">
                    {voiceConnected
                      ? 'Microphone live — speak naturally or interrupt anytime.'
                      : 'Start a session to talk hands-free with 24kHz real-time voice audio.'}
                  </p>
                ) : (
                  voiceLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className={`text-xs leading-relaxed ${
                        entry.role === 'user'
                          ? 'text-[var(--text-secondary)]'
                          : 'text-[var(--text-primary)] font-medium'
                      }`}
                    >
                      <span className="font-mono text-[10px] text-[var(--text-muted)] mr-2">
                        {entry.role === 'user' ? 'YOU' : 'JARVIS'}
                      </span>
                      <span>{entry.text}</span>
                    </div>
                  ))
                )}
              </div>

              {voiceConnected && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={voiceTextTurn}
                    onChange={(e) => setVoiceTextTurn(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') sendVoiceTextTurn();
                    }}
                    placeholder="Or type a message into the active voice session..."
                    className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={sendVoiceTextTurn}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs text-[var(--text-primary)] cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. LIVE TRANSLATE TAB */}
        {tab === 'translate' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Real-Time Speech Interpreter (gemini-3.5-live-translate-preview)
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Speak into your microphone and hear instant spoken translation with live captions.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <select
                  value={targetLang}
                  disabled={translateConnected || translateConnecting}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  {TARGET_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      Target: {l.label} ({l.code})
                    </option>
                  ))}
                </select>

                {translateConnected || translateConnecting ? (
                  <button
                    type="button"
                    onClick={stopAllLiveSockets}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-medium cursor-pointer"
                  >
                    <MicOff className="w-3.5 h-3.5" />
                    <span>{translateConnecting ? 'Connecting...' : 'Stop Translator'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startTranslateSession}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>Start Live Translation</span>
                  </button>
                )}
              </div>
            </div>

            {translateError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {translateError}
              </div>
            )}

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4 min-h-[240px] max-h-[380px] overflow-y-auto space-y-2.5">
              {translateLogs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-12">
                  {translateConnected
                    ? 'Listening — speak in any language to translate in real time.'
                    : 'Choose a target language and start live audio translation.'}
                </p>
              ) : (
                translateLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`p-2.5 rounded-lg text-xs ${
                      entry.role === 'user'
                        ? 'bg-[var(--surface-bg)] text-[var(--text-secondary)]'
                        : 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-[var(--text-muted)] mr-2">
                      {entry.role === 'user' ? 'ORIGINAL' : targetLang.toUpperCase()}
                    </span>
                    {entry.text}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 3. TRANSCRIBE TAB */}
        {tab === 'transcribe' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {liveTranscribeActive || liveTranscribeConnecting ? (
                  <button
                    type="button"
                    onClick={stopAllLiveSockets}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-medium cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>
                      {liveTranscribeConnecting ? 'Connecting...' : 'Stop Live Dictation'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startLiveTranscribeSession}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Waves className="w-3.5 h-3.5" />
                    <span>Live Stream Transcribe</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void toggleClipRecorder()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                    isRecordingClip
                      ? 'border-red-500/40 bg-red-500/10 text-red-400'
                      : 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{isRecordingClip ? 'Stop & Transcribe Clip' : 'Record Audio Clip'}</span>
                </button>

                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{transcribeBusy ? 'Transcribing...' : 'Upload Audio File'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    disabled={transcribeBusy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadAudioFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <input
                type="text"
                value={transcribeLang}
                onChange={(e) => setTranscribeLang(e.target.value)}
                placeholder="Lang hint (e.g. en-US)"
                className="w-36 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
              />
            </div>

            {transcribeError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {transcribeError}
              </div>
            )}

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4 min-h-[220px] space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>Models: gemini-3.5-transcribe-live & gemini-3.5-transcribe</span>
                <button
                  type="button"
                  onClick={() => {
                    setFinalTranscript('');
                    setInterimText('');
                  }}
                  className="hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <textarea
                rows={8}
                value={
                  interimText
                    ? `${finalTranscript}${finalTranscript ? ' ' : ''}${interimText}`
                    : finalTranscript
                }
                onChange={(e) => setFinalTranscript(e.target.value)}
                placeholder="Real-time dictation or uploaded audio transcripts appear here..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-y leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* 4. NEURAL TTS TAB */}
        {tab === 'tts' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Model</span>
                <select
                  value={ttsModel}
                  onChange={(e) =>
                    setTtsModel(
                      e.target.value as 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts',
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="gemini-3.8-flash-lite-tts">gemini-3.8-flash-lite-tts</option>
                  <option value="gemini-3.8-flash-tts">gemini-3.8-flash-tts</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Voice Persona</span>
                <select
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value as (typeof VOICES)[number])}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  {VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Delivery Style</span>
                <input
                  type="text"
                  value={ttsStyle}
                  onChange={(e) => setTtsStyle(e.target.value)}
                  placeholder="e.g. calm, documentary narrator"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                />
              </label>
            </div>

            <textarea
              rows={4}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              placeholder="Enter text to render as natural speech WAV audio..."
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
            />

            {ttsError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {ttsError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={ttsBusy || !ttsText.trim()}
                onClick={() => void handleSynthesizeTts()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{ttsBusy ? 'Synthesizing...' : 'Generate Speech WAV'}</span>
              </button>

              {ttsAudioUrl && (
                <div className="flex items-center gap-3 flex-1 max-w-md">
                  <audio controls autoPlay src={ttsAudioUrl} className="w-full h-9" />
                  <a
                    href={ttsAudioUrl}
                    download="jarvis-speech.wav"
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs text-[var(--text-primary)] whitespace-nowrap"
                  >
                    Save WAV
                  </a>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
