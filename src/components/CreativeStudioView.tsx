import { useState } from 'react';
import {
  Download,
  FileSearch,
  Film,
  Image as ImageIcon,
  Music,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { jarvisApi } from '../client/api';
import { fileToBase64Payload } from '../client/audio';
import { useFirebase } from '../lib/firebase';
import { SafeMarkdown } from './SafeMarkdown';

type StudioTab = 'image' | 'music' | 'video' | 'docs';

export function CreativeStudioView() {
  const { user, saveCreationToCloud } = useFirebase();
  const [tab, setTab] = useState<StudioTab>('image');

  // --- Image Studio ---
  const [imgPrompt, setImgPrompt] = useState(
    'Minimalist industrial design sketch of an AI desktop console in brushed titanium and warm amber glow',
  );
  const [imgModel, setImgModel] = useState<'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1'>(
    'gemini-3.1-flash-lite-image',
  );
  const [imgRatio, setImgRatio] = useState('1:1');
  const [imgSize, setImgSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [useImgSearch, setUseImgSearch] = useState(false);
  const [imgRef, setImgRef] = useState<{ data: string; mimeType: string; name: string } | null>(
    null,
  );
  const [imgResult, setImgResult] = useState<{
    imageDataUrl: string;
    text: string;
    model: string;
  } | null>(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  // --- Music Studio ---
  const [musicPrompt, setMusicPrompt] = useState(
    'Atmospheric cyberpunk ambient synthwave at 96 BPM with warm analog pads and crisp percussion',
  );
  const [musicModel, setMusicModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>(
    'lyria-3-clip-preview',
  );
  const [musicRefImg, setMusicRefImg] = useState<{
    data: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [musicResult, setMusicResult] = useState<{
    audioDataUrl: string;
    lyrics: string;
    model: string;
  } | null>(null);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);

  // --- Video Studio ---
  const [videoPrompt, setVideoPrompt] = useState(
    'Smooth slow orbital camera dolly around a glowing copper-and-glass chronometer in soft studio lighting',
  );
  const [videoRatio, setVideoRatio] = useState<'16:9' | '9:16'>('16:9');
  const [videoRes, setVideoRes] = useState<'360p' | '720p' | '1080p'>('720p');
  const [videoRefImg, setVideoRefImg] = useState<{
    data: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [videoResult, setVideoResult] = useState<{
    videoDataUrl: string;
    model: string;
  } | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  // --- Document Analyzer ---
  const [docFile, setDocFile] = useState<{
    data: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [docUrl, setDocUrl] = useState('');
  const [docPrompt, setDocPrompt] = useState(
    'Summarize the key points, figures, obligations, and actionable next steps.',
  );
  const [docMode, setDocMode] = useState<'summary' | 'qa' | 'structured'>('summary');
  const [docResult, setDocResult] = useState<{ text: string; model: string } | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const handleGenerateImage = async () => {
    if (!imgPrompt.trim() || imgBusy) return;
    setImgError(null);
    setImgBusy(true);
    try {
      const res = await jarvisApi.generateImage({
        prompt: imgPrompt.trim(),
        model: imgModel,
        aspectRatio: imgRatio,
        imageSize: imgSize,
        useGoogleSearch: useWebSearch,
        useImageSearch: useImgSearch,
        referenceImage: imgRef ? { data: imgRef.data, mimeType: imgRef.mimeType } : undefined,
      });
      setImgResult(res);
      if (user) {
        void saveCreationToCloud({
          kind: 'image',
          title: imgPrompt.trim().slice(0, 80),
          prompt: imgPrompt.trim(),
          model: res.model,
          summary: res.text || 'Generated image asset',
        }).catch(() => {});
      }
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Image generation failed.');
    } finally {
      setImgBusy(false);
    }
  };

  const handleGenerateMusic = async () => {
    if (!musicPrompt.trim() || musicBusy) return;
    setMusicError(null);
    setMusicBusy(true);
    try {
      const res = await jarvisApi.generateMusic({
        prompt: musicPrompt.trim(),
        model: musicModel,
        referenceImage: musicRefImg
          ? { data: musicRefImg.data, mimeType: musicRefImg.mimeType }
          : undefined,
      });
      setMusicResult(res);
      if (user) {
        void saveCreationToCloud({
          kind: 'music',
          title: musicPrompt.trim().slice(0, 80),
          prompt: musicPrompt.trim(),
          model: res.model,
          summary: res.lyrics ? res.lyrics.slice(0, 400) : 'Lyria generated music track',
        }).catch(() => {});
      }
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Music generation failed.');
    } finally {
      setMusicBusy(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!videoPrompt.trim() || videoBusy) return;
    setVideoError(null);
    setVideoBusy(true);
    try {
      const res = await jarvisApi.generateVideo({
        prompt: videoPrompt.trim(),
        aspectRatio: videoRatio,
        resolution: videoRes,
        duration: '8s',
        referenceImage: videoRefImg
          ? { data: videoRefImg.data, mimeType: videoRefImg.mimeType }
          : undefined,
      });
      setVideoResult(res);
      if (user) {
        void saveCreationToCloud({
          kind: 'video',
          title: videoPrompt.trim().slice(0, 80),
          prompt: videoPrompt.trim(),
          model: res.model,
          summary: videoRefImg ? 'Animated image-to-video clip' : 'Text-to-video clip',
        }).catch(() => {});
      }
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video generation failed.');
    } finally {
      setVideoBusy(false);
    }
  };

  const handleAnalyzeDocument = async () => {
    if (!docPrompt.trim() || (!docFile && !docUrl.trim()) || docBusy) return;
    setDocError(null);
    setDocBusy(true);
    try {
      const res = await jarvisApi.analyzeDocument({
        fileName: docFile?.name || 'url-document',
        mimeType: docFile?.mimeType || 'text/plain',
        base64Data: docFile?.data,
        url: docUrl.trim() || undefined,
        prompt: docPrompt.trim(),
        outputMode: docMode,
      });
      setDocResult(res);
      if (user) {
        void saveCreationToCloud({
          kind: 'document',
          title: docFile?.name || docUrl.trim() || 'Document Analysis',
          prompt: docPrompt.trim(),
          model: res.model,
          summary: res.text.slice(0, 1200),
        }).catch(() => {});
      }
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setDocBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Media & Document Creative Studio
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Create & edit studio imagery, compose Lyria tracks, animate video clips, and inspect
              PDFs, spreadsheets, slides, or URLs.
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] self-start">
            <button
              type="button"
              onClick={() => setTab('image')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'image'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Images</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('music')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'music'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>Music</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('video')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'video'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Video & Animate</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('docs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'docs'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileSearch className="w-3.5 h-3.5" />
              <span>Analyze Docs</span>
            </button>
          </div>
        </div>

        {/* 1. IMAGES */}
        {tab === 'image' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Model</span>
                <select
                  value={imgModel}
                  onChange={(e) =>
                    setImgModel(
                      e.target.value as 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1',
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="gemini-3.1-flash-lite-image">
                    gemini-3.1-flash-lite-image (Fast)
                  </option>
                  <option value="gemini-nano-banana-2.1">
                    gemini-nano-banana-2.1 (Pro / 4K / Grounded)
                  </option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Aspect Ratio</span>
                <select
                  value={imgRatio}
                  onChange={(e) => setImgRatio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="4:3">4:3 Classic</option>
                  <option value="3:4">3:4 Portrait</option>
                  <option value="21:9">21:9 Cinema</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Resolution (Nano Banana 2.1)</span>
                <select
                  value={imgSize}
                  onChange={(e) => setImgSize(e.target.value as '1K' | '2K' | '4K')}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="1K">1K Standard</option>
                  <option value="2K">2K High</option>
                  <option value="4K">4K Ultra</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useWebSearch}
                  onChange={(e) => setUseWebSearch(e.target.checked)}
                  className="accent-[var(--accent-color)]"
                />
                <span>Ground with Google Web Search</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useImgSearch}
                  onChange={(e) => setUseImgSearch(e.target.checked)}
                  className="accent-[var(--accent-color)]"
                />
                <span>Ground with Image Search</span>
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer hover:text-[var(--text-primary)]">
                <Upload className="w-3.5 h-3.5" />
                <span>{imgRef ? `Edit: ${imgRef.name}` : 'Upload Image to Edit'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const p = await fileToBase64Payload(f);
                      setImgRef({ data: p.base64, mimeType: p.mimeType, name: p.name });
                    }
                    e.target.value = '';
                  }}
                />
              </label>
              {imgRef && (
                <button
                  type="button"
                  onClick={() => setImgRef(null)}
                  className="inline-flex items-center gap-1 text-red-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Clear reference
                </button>
              )}
            </div>

            <textarea
              rows={3}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Describe the scene to generate or edits to apply to your uploaded image..."
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
            />

            {imgError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {imgError}
              </div>
            )}

            <button
              type="button"
              disabled={imgBusy || !imgPrompt.trim()}
              onClick={() => void handleGenerateImage()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{imgBusy ? 'Rendering...' : imgRef ? 'Edit Image' : 'Generate Image'}</span>
            </button>

            {imgResult && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                <img
                  src={imgResult.imageDataUrl}
                  alt="Generated visual"
                  className="max-h-[460px] rounded-xl border border-[var(--border-hairline)] object-contain bg-black/20"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>Rendered by {imgResult.model}</span>
                  <a
                    href={imgResult.imageDataUrl}
                    download="jarvis-studio-image.png"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-[var(--text-primary)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PNG</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. MUSIC */}
        {tab === 'music' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Lyria Engine</span>
                <select
                  value={musicModel}
                  onChange={(e) =>
                    setMusicModel(
                      e.target.value as 'lyria-3-clip-preview' | 'lyria-3-pro-preview',
                    )
                  }
                  className="block px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="lyria-3-clip-preview">lyria-3-clip-preview (30s Clip)</option>
                  <option value="lyria-3-pro-preview">
                    lyria-3-pro-preview (Full Structured Track)
                  </option>
                </select>
              </label>

              <label className="mt-4 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {musicRefImg ? `Mood Image: ${musicRefImg.name}` : 'Optional Visual Mood Image'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const p = await fileToBase64Payload(f);
                      setMusicRefImg({ data: p.base64, mimeType: p.mimeType, name: p.name });
                    }
                    e.target.value = '';
                  }}
                />
              </label>
              {musicRefImg && (
                <button
                  type="button"
                  onClick={() => setMusicRefImg(null)}
                  className="mt-4 text-xs text-red-400 cursor-pointer"
                >
                  Clear image
                </button>
              )}
            </div>

            <textarea
              rows={3}
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder="Describe genre, instruments, BPM, mood, or vocal/instrumental instructions..."
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
            />

            {musicError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {musicError}
              </div>
            )}

            <button
              type="button"
              disabled={musicBusy || !musicPrompt.trim()}
              onClick={() => void handleGenerateMusic()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              <Music className="w-3.5 h-3.5" />
              <span>{musicBusy ? 'Composing audio...' : 'Compose Music'}</span>
            </button>

            {musicResult && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <audio controls src={musicResult.audioDataUrl} className="flex-1 min-w-[240px]" />
                  <a
                    href={musicResult.audioDataUrl}
                    download="jarvis-lyria-track.mp3"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Audio</span>
                  </a>
                </div>
                {musicResult.lyrics && (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-3.5 text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                    {musicResult.lyrics}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. VIDEO & ANIMATE IMAGE */}
        {tab === 'video' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Aspect Ratio</span>
                <select
                  value={videoRatio}
                  onChange={(e) => setVideoRatio(e.target.value as '16:9' | '9:16')}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Vertical</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Resolution</span>
                <select
                  value={videoRes}
                  onChange={(e) => setVideoRes(e.target.value as '360p' | '720p' | '1080p')}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="360p">360p Fast Preview</option>
                </select>
              </label>

              <div className="flex items-end">
                <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer truncate">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {videoRefImg ? `Animate: ${videoRefImg.name}` : 'Optional Start Image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const p = await fileToBase64Payload(f);
                        setVideoRefImg({ data: p.base64, mimeType: p.mimeType, name: p.name });
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {videoRefImg && (
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Animating uploaded image with gemini-omni-1.2-flash</span>
                <button
                  type="button"
                  onClick={() => setVideoRefImg(null)}
                  className="text-red-400 cursor-pointer"
                >
                  Remove image (switch to text-to-video)
                </button>
              </div>
            )}

            <textarea
              rows={3}
              value={videoPrompt}
              onChange={(e) => setVideoPrompt(e.target.value)}
              placeholder="Describe camera motion, subject action, lighting, and atmosphere..."
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
            />

            {videoError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {videoError}
              </div>
            )}

            <button
              type="button"
              disabled={videoBusy || !videoPrompt.trim()}
              onClick={() => void handleGenerateVideo()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              <Film className="w-3.5 h-3.5" />
              <span>
                {videoBusy
                  ? 'Synthesizing MP4 video (may take ~30–90s)...'
                  : videoRefImg
                    ? 'Animate Image into Video'
                    : 'Generate Video'}
              </span>
            </button>

            {videoResult && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                <video
                  controls
                  autoPlay
                  loop
                  src={videoResult.videoDataUrl}
                  className="max-h-[420px] w-full rounded-xl border border-[var(--border-hairline)] bg-black"
                />
                <div className="flex justify-between items-center text-xs text-[var(--text-muted)]">
                  <span>Rendered by {videoResult.model}</span>
                  <a
                    href={videoResult.videoDataUrl}
                    download="jarvis-video.mp4"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-[var(--text-primary)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP4</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. DOCUMENT & FILE ANALYZER */}
        {tab === 'docs' && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 inline-flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--canvas-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <span className="inline-flex items-center gap-2 truncate">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {docFile
                      ? `${docFile.name} (${docFile.mimeType})`
                      : 'Upload PDF, DOCX, XLSX, PPTX, TXT, CSV, or Markdown'}
                  </span>
                </span>
                {docFile && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setDocFile(null);
                    }}
                    className="text-red-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.json,application/pdf,text/plain,text/csv"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const p = await fileToBase64Payload(f);
                      setDocFile({ data: p.base64, mimeType: p.mimeType, name: p.name });
                    }
                    e.target.value = '';
                  }}
                />
              </label>

              <select
                value={docMode}
                onChange={(e) => setDocMode(e.target.value as 'summary' | 'qa' | 'structured')}
                className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
              >
                <option value="summary">Executive Summary & Risks</option>
                <option value="qa">Direct Q&A</option>
                <option value="structured">Structured Table & JSON Extract</option>
              </select>
            </div>

            <input
              type="url"
              value={docUrl}
              onChange={(e) => setDocUrl(e.target.value)}
              placeholder="Optional public document or webpage URL to include via urlContext..."
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
            />

            <textarea
              rows={3}
              value={docPrompt}
              onChange={(e) => setDocPrompt(e.target.value)}
              placeholder="Ask questions or specify what to extract from the document..."
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
            />

            {docError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {docError}
              </div>
            )}

            <button
              type="button"
              disabled={docBusy || !docPrompt.trim() || (!docFile && !docUrl.trim())}
              onClick={() => void handleAnalyzeDocument()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              <FileSearch className="w-3.5 h-3.5" />
              <span>{docBusy ? 'Analyzing...' : 'Analyze with Gemini 4 Hydrogen'}</span>
            </button>

            {docResult && (
              <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2">
                <p className="text-[11px] text-[var(--text-muted)] font-mono">
                  Analyzed by {docResult.model}
                </p>
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4">
                  <SafeMarkdown content={docResult.text} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
