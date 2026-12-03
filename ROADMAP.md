# JARVIS Development Roadmap

## Phase 0 — Foundation & Architecture [Implemented]
- Core documentation (`PROJECT.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `FEATURES.md`, `SECURITY.md`, `CHANGELOG.md`, `TEST_PLAN.md`)
- Shared TypeScript domain contracts (`src/shared/types.ts`)
- Modular Express + Vite full-stack server architecture (`server.ts`)
- `ModelProvider` and `StorageAdapter` abstractions

## Phase 1 — First Functional Version [Implemented & Verified]
- Desktop-first collapsible sidebar navigation & responsive layout
- Home screen with command box, quick-start prompts, recent activity, and customizable widgets
- Assistant workspace with real `gemini-4-hydrogen` SSE streaming, stop generation, and retry/error handling
- Persistent conversations and user personalization settings via server-side storage
- Customizable Dark / Light / System themes, 5 accent colors, interface density, and assistant persona settings
- Live Gemini connection check in Connections

## Phase 2 — The JARVIS Brain [Implemented]
- Intent recognition (`IntentProcessor`) via structured Gemini JSON classification
- Structured multi-step task planning (`Planner`) bound to registered tools
- Unified tool interface & `ToolRegistry` with 7 safe Phase 2 tools (workspace inspection, SSRF-protected public URL fetch, safe math parser, AI synthesis, downloadable artifact generator, explicit-confirmation conversation save)
- `PermissionBroker` enforcing 4 permission tiers (`read_only`, `prepare_only`, `approved_execution`, `explicit_confirmation`) and configurable `balanced` / `strict` approval policy
- Persistent `TaskManager` supporting `draft`, `planned`, `waiting_for_approval`, `running`, `paused`, `completed`, `failed`, `cancelled`, startup recovery, execution logs, and `VerificationService`
- Dedicated `Tasks` workspace UI + `Plan as Task` integration in Home and Assistant

## Phase 3 — Windows Desktop Agent & Tauri Packaging [Planned]
- Separate paired Windows local agent with strict allowlist
- Application launching, window detection, UI Automation, and safe file operations
- Tauri desktop packaging for Windows

## Phase 4 — Multi-Model System [Planned]
- OpenAI, Anthropic Claude, xAI Grok, and local model adapters
- Intelligent task-based model routing, fallback, and cost/usage tracking

## Phase 5 — Memory [Planned]
- Inspectable, editable, deletable long-term preferences, project memory, and knowledge store

## Phase 6 — Advanced Browser & Computer Use [Planned]
- Isolated Playwright browser workflows and verified visual computer-use fallbacks

## Phase 7 — Multi-Agent System [Planned]
- Coordinated specialist agents (Research, Coding, Browser, File, Verification)

## Phase 8 — Google & External Integrations [Planned]
- OAuth integrations for Gmail, Drive, Calendar, Docs, Sheets, Slides, Tasks, and MCP servers

## Phase 9 — Voice [Planned]
- Gemini Live API real-time conversational voice, push-to-talk, and interruption handling

## Phase 10 — Automations & Proactive Features [Planned]
- Durable background scheduler, event triggers, and morning/evening briefings

## Phase 11 — Advanced Expansion [Planned]
- Persistent cloud workspace, custom skill builder, and future mobile companion API
