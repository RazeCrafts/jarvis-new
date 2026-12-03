# JARVIS Development Roadmap

## Phase 0 — Foundation & Architecture [Implemented]
- Core documentation (`PROJECT.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `FEATURES.md`, `SECURITY.md`, `CHANGELOG.md`, `TEST_PLAN.md`)
- Shared TypeScript domain contracts (`src/shared/types.ts`)
- Modular Express + Vite full-stack server architecture (`server.ts`)
- `ModelProvider` and `StorageAdapter` abstractions

## Phase 1 — First Functional Version [Implemented & API-Verified]
- Desktop-first collapsible sidebar navigation & responsive layout
- Home screen with command box, quick-start prompts, recent activity, and customizable widgets
- Assistant workspace with real `gemini-4-hydrogen` SSE streaming, stop generation, and retry/error handling
- Persistent conversations and user personalization settings via server-side storage
- Customizable Dark / Light / System themes, 5 accent colors, interface density, and assistant persona settings
- Live Gemini connection check in Connections

## Phase 2 — The JARVIS Brain [Planned]
- Intent recognition and structured multi-step task planning
- Persistent task manager (`Draft`, `Planned`, `Waiting for Approval`, `Running`, `Paused`, `Completed`, `Failed`, `Cancelled`)
- Tool registry, permission broker, execution audit logs, and verification service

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
