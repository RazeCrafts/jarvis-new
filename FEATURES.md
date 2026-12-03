# JARVIS Feature Status Tracker

Status key: `Planned` | `Prepared` | `Implemented` | `Tested`

| Area | Feature | Phase | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Foundation | Architecture, `ModelProvider`, `StorageAdapter` | 0 | Tested | Atomic JSON storage v4 (`data/jarvis-db.json`) |
| UI Studio | Open-assistant layout, `ModelsBar`, `Cmd/Ctrl+K` palette, drawers | 1 | Tested | Global Models Bar, Spatial Home dock, Assistant & Tasks |
| Theme Studio | 6 themes, 8 accents, 3 font pairings, 3 densities | 1 | Tested | Persisted in `/api/settings` with legacy theme migration |
| Assistant | Multi-provider SSE streaming, Ask-First route prompt, Side-by-Side Compare | 1 | Tested | Failover badges, Remember, Regenerate |
| Brain | `IntentProcessor`, `Planner`, `PermissionBroker`, `VerificationService`, `TaskManager` | 2 | Tested | 7 built-in tools + specialist role assignment |
| Desktop Bridge | Scoped device pairing tokens & allowlist UI | 3 | Tested | `/api/pairings`; awaits local Windows companion |
| Multi-Model | `ModelRouter` (15+ built-in & custom providers), live `/models` discovery, auto-failover | 4 | Tested | Task-aware dynamic routing, Secrets Setup Guide, Compare API |
| Memory | Inspectable, editable, toggleable long-term memory | 5 | Tested | `/api/memories` injected into Assistant & Planner |
| Specialists | Specialist delegation (`Researcher`..`Operator`) | 6–7 | Implemented | Assigned during planning and shown per step |
| Integrations | Google Workspace & MCP readiness listing | 8 | Prepared | Honest status; awaits OAuth / MCP setup |
| Voice | Browser Web Speech dictation & read-aloud | 9 | Implemented | Gated cleanly on browser API support |
| Automations | Reusable workflows, `Run Now`, active-server scheduler | 10 | Tested | `/api/automations` triggers real `TaskManager` jobs |
| Custom Skills | Dynamic `skill_*` tools + Deliverables Library | 11 | Tested | `/api/skills` syncs live with `/api/tools` |
| Live & Audio | Voice Live, Live Translation, Audio Transcribe & Neural TTS | 12 | Implemented | `/ws/live-*`, `/api/audio/*` (`gemini-3.8-live`, `gemini-3.5-live-translate-preview`, `gemini-3.8-flash-tts`) |
| Media & Docs | Image Studio, Lyria Music, Omni Video & Document Analyzer | 12 | Implemented | `/api/media/*`, `/api/docs/analyze` (`gemini-3.1-flash-lite-image`, `lyria-3-*`, `gemini-omni-1.2-flash`) |
| Research & Decisions | Deep Research Agent & Calibrated Decisions API | 12 | Implemented | `/api/research/*`, `/api/decisions/evaluate` (`deep-research-preview-04-2026`, `gemini-decision-1`) |
| Grounding & Search | Google Search/Maps Grounding + Multimodal Embeddings Search | 12 | Implemented | SSE grounding sources + `/api/search/semantic` (`gemini-embedding-2`) |
| Maps & Worlds | Google Maps Places/Routes + Three.js 3D Game/Craft & Genie 4 WebRTC | 12 | Implemented | `@vis.gl/react-google-maps`, `three`, `/api/worlds/session` (`models/genie-4`) |
| Cloud Account | Firebase Auth (Google Sign-In) & Firestore Cloud Sync | 12 | Implemented | `src/lib/firebase.tsx` + hardened `firestore.rules` |

