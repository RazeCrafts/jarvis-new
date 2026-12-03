# Changelog

## [0.5.0] - 2026-12-03

### Added (Full Multimodal Studio, Live WebSockets, Grounding, Maps, 3D & Genie 4, Firebase Sync)
- **Live Voice, Translation, Transcribe & Neural TTS (`LiveStudioView.tsx`, `liveBridge.ts`):** Bidirectional PCM WebSockets (`/ws/live-voice`, `/ws/live-translate`, `/ws/live-transcribe`), offline audio transcription, and Gemini Neural TTS playback (`gemini-3.8-flash-lite-tts` / `gemini-3.8-flash-tts`).
- **Creative Media & Document Analyzer (`CreativeStudioView.tsx`, `geminiSuites.ts`):** Image generation & editing (`gemini-3.1-flash-lite-image`, `gemini-nano-banana-2.1`), Lyria 3 music generation (`lyria-3-clip-preview`, `lyria-3-pro-preview`), Omni 1.2 Flash video generation & image animation, and PDF/Office/URL document analysis.
- **Deep Research & Decisions API (`ResearchDecideView.tsx`):** Background-polled `deep-research-preview-04-2026` with thinking summaries, collaborative planning, and `gemini-decision-1` calibrated binary/choice/scoring evaluation.
- **Search & Maps Grounding + Multimodal Smart Search (`AssistantView.tsx`, `LibraryMemoryView.tsx`):** Live Google Search and Google Maps citations in chat plus `gemini-embedding-2` multimodal cosine similarity search across memories, tasks, and threads.
- **Google Maps Platform & 3D / Genie 4 Worlds (`MapsView.tsx`, `WorldsStudioView.tsx`):** Interactive Maps with Places Autocomplete, Routes API, and Maps-grounded Q&A alongside Orbital Defense 3D, Quantum Core Three.js Craft Studio, and Genie 4 WebRTC Playable Worlds.
- **Firebase Authentication & Firestore Sync (`src/lib/firebase.tsx`, `firestore.rules`):** Google Sign-In and cross-device cloud sync for creations and theme preferences.

## [0.4.0] - 2026-12-03

### Added (Universal Models Bar, 15+ Providers, Dynamic Task Routing & Quota Failover)
- **Global Models Bar (`ModelsBar.tsx`) & Custom Model IDs:** Persistent header popover to switch routing modes (`Smart Auto`, `Ask First`, `Pinned`), toggle automatic quota failover, search all 15+ providers, fetch live model lists (`/api/providers/:id/models`), or specify any custom model ID.
- **15+ Built-in & Unlimited Custom Providers (`ModelRouter.ts`, `/api/providers/custom`):** Added Groq, DeepSeek, OpenRouter, Mistral, Together, Fireworks, Cerebras, Perplexity, Cohere, Ollama, and LM Studio alongside Gemini, OpenAI, Anthropic, and xAI Grok, plus SSRF-safe custom OpenAI/Anthropic/Gemini-compatible endpoint registration referencing server environment variable names only.
- **Dynamic Task-Aware Routing & Ask-First Prompt (`/api/brain/route`, `ConnectionsView.tsx`):** Editable per-task routing rules (`fast_chat`, `complex_reasoning`, `coding`, `creative_writing`, `planning_verification`) defaulting to dynamic capability/latency scoring (`best_match`) plus an interactive Ask-Before-Send route recommendation card in `HomeView` and `AssistantView`.
- **Automatic Quota Failover & Cooldown Tracking (`ModelRouter.ts`):** Detects `429` / `RESOURCE_EXHAUSTED` / provider failures, marks providers in a `90s` cooldown, switches seamlessly to the best backup ready provider, and records truthful `failoverFrom` / `failoverReason` attribution.
- **Side-by-Side Model Compare Arena (`/api/assistant/compare`, `AssistantView.tsx`) & Secrets Setup Guide:** Compare any two configured providers on the same prompt side-by-side and follow the zero-input Secrets Setup Guide with one-click env var copy.

## [0.3.0] - 2026-12-03

### Changed & Added (Open-Assistant Studio Redesign + Phases 4–11)
- **Open-Assistant UI/UX Redesign:** Replaced the 3-pane SaaS layout with a spatial focal Home prompt dock, centered Assistant reading/writing canvas, slide-over Threads and Tasks drawers, minimal top bar, and `Cmd/Ctrl + K` Command Palette (`CommandPalette.tsx`).
- **Expanded Theme Studio (`src/client/theme.ts`, `src/index.css`, `SettingsView.tsx`):** Added 6 themes (`Obsidian`, `Midnight`, `Forest`, `Paper`, `Nordic`, `System`), 8 accent tones, 3 font pairings (`Modern Studio`, `Editorial Serif`, `Technical Mono`), and 3 interface density levels.
- **Multi-Model Router (`ModelRouter.ts`, `OpenAICompatibleProvider.ts`, `AnthropicProvider.ts`):** Added server-side routing across Gemini, OpenAI, Anthropic Claude, xAI Grok, and Local OpenAI-compatible endpoints, per-provider connection checks (`/api/health/provider/:id`), and persistent usage/latency logging (`/api/usage`).
- **Long-Term Memory (`MemoryManager.ts`, `/api/memories`, `LibraryMemoryView.tsx`):** Inspectable, editable, toggleable memories injected into Assistant and Planner context when enabled, plus one-click `Remember` on Assistant replies.
- **Custom Skills & Specialist Roles (`SkillManager.ts`, `/api/skills`, `Planner.ts`):** User-created `skill_*` tools dynamically registered into `ToolRegistry` and specialist roles assigned per task step.
- **Automations & Briefings (`AutomationEngine.ts`, `/api/automations`, `AutomationsView.tsx`):** Saved workflows with `Run Now` task execution and active-server cadence scheduling.
- **Voice & Desktop Bridge:** Browser Web Speech API dictation and read-aloud controls, plus scoped Windows Desktop Agent pairing tokens (`/api/pairings`) in `ConnectionsView.tsx`.

## [0.2.0] - 2026-12-03
- Added Phase 2 JARVIS Brain (`IntentProcessor`, `Planner`, `PermissionBroker`, `VerificationService`, `TaskManager`, `ToolRegistry`, `TasksView.tsx`).

## [0.1.0] - 2026-12-03
- Initial Phase 0 + Phase 1 foundation.
