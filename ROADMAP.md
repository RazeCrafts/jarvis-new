# JARVIS Development Roadmap

## Phase 0 — Foundation & Architecture [Implemented]
- Core documentation (`PROJECT.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `FEATURES.md`, `SECURITY.md`, `CHANGELOG.md`, `TEST_PLAN.md`)
- Shared TypeScript domain contracts (`src/shared/types.ts`)
- Modular Express + Vite full-stack server architecture (`server.ts`)
- `ModelProvider` and `StorageAdapter` abstractions

## Phase 1 — Open-Assistant Studio & Core Assistant [Implemented & Verified]
- Airy open-assistant workspace with collapsible slim rail, minimal top bar, `Cmd/Ctrl + K` Command Palette, and slide-over Threads & Tasks drawers
- Theme Studio featuring 6 curated themes (`Obsidian`, `Midnight`, `Forest`, `Paper`, `Nordic`, `System`), 8 accent tones, 3 font pairings (`Modern Studio`, `Editorial Serif`, `Technical Mono`), and 3 density modes
- Real streaming conversations, stop generation, regenerate, and persistent thread management

## Phase 2 — The JARVIS Brain [Implemented]
- Intent recognition (`IntentProcessor`), structured multi-step `Planner`, `PermissionBroker`, `VerificationService`, and persistent `TaskManager`
- `ToolRegistry` with 7 safe built-in tools + dynamic custom skill integration

## Phase 3 — Windows Desktop Agent & Tauri Packaging [Bridge Prepared]
- Scoped one-time pairing token & capability allowlist management (`DesktopPairingRecord`, `/api/pairings`, Connections UI)
- Requires the separate local Windows/Tauri companion executable for real OS control

## Phase 4 — Multi-Model System [Implemented & Verified]
- `ModelRouter` supporting 15+ built-in AI providers plus custom OpenAI/Anthropic/Gemini-compatible endpoints via server-side environment secrets (and keyless Ollama/LM Studio)
- Global `ModelsBar`, live `/models` discovery, task-based routing matrix (`auto_route`, `ask_confirm`, `manual`), automatic quota/429 failover with cooldowns, Side-by-Side Model Compare Arena, and persistent usage/latency ledger (`/api/usage`)

## Phase 5 — Long-Term Memory [Implemented]
- `MemoryManager` + `/api/memories` CRUD with categories (`preference`, `project`, `fact`, `task_summary`)
- Inspectable, editable, toggleable, and injectable into Assistant and Planner context

## Phase 6 & 7 — Specialist Delegation & Web Context [Implemented]
- Specialist role assignment (`Researcher`, `Analyst`, `Coder`, `Writer`, `Verifier`, `Operator`) on task steps
- SSRF-protected public web page fetch (`web_fetch_url`) with untrusted-content isolation

## Phase 8 — Google Workspace & MCP Integrations [Prepared]
- Honest readiness surface in Connections awaiting Google Workspace OAuth consent or MCP server configuration

## Phase 9 — Voice [Implemented — Web Speech]
- Real browser Web Speech API push-to-talk dictation in Home and Assistant + optional `speechSynthesis` read-aloud

## Phase 10 — Automations & Briefings [Implemented]
- `AutomationEngine` + `/api/automations` CRUD, `Run Now` execution via `TaskManager`, and active-server cadence scheduler

## Phase 11 — Custom Skills & Deliverables Library [Implemented]
- `SkillManager` creating reusable `skill_*` tools dynamically registered into `ToolRegistry`
- Unified Library, Memory & Deliverables view with real artifact downloads
