# JARVIS Feature Status Tracker

Status key: `Planned` | `In progress` | `Implemented` | `Tested` | `Blocked`

| Area | Feature | Phase | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Foundation | Architecture & phase documentation | 0 | Tested | Core specs and interfaces verified |
| Foundation | `ModelProvider` abstraction | 0 | Tested | Server-side provider interface |
| Foundation | `StorageAdapter` abstraction | 0 | Tested | `FileStorageAdapter` verified via API CRUD |
| UI Shell | Collapsible sidebar navigation | 1 | Implemented | Desktop & narrow viewport support + task badge |
| UI Shell | Dark / Light / System themes | 1 | Implemented | CSS variables + Tailwind v4 `@custom-variant dark` |
| UI Shell | Custom accent colors & density | 1 | Implemented | 5 accents, Comfortable/Compact density |
| Home | Command input & quick actions | 1 | Implemented | Launches Assistant chat or Phase 2 tasks |
| Home | Customizable Home widgets | 1 | Implemented | Active Tasks, Quick Starts, Conversations, Readiness |
| Assistant | Real `gemini-4-hydrogen` streaming | 1 | Implemented | Verified SSE plumbing; live key pending in container |
| Assistant | Stop generation & error recovery | 1 | Implemented | AbortController + partial text preservation |
| Assistant | Conversation persistence | 1 | Tested | Create, get, rename, delete, export verified |
| Connections | Live Gemini API health check | 1 | Tested | Verified `/api/health/gemini` error/status handling |
| Settings | Assistant persona, reasoning & approval mode | 1–2 | Tested | Settings persistence verified via `/api/settings` |
| Brain | `ToolRegistry` & 7 safe Phase 2 tools | 2 | Tested | `/api/tools`, safe math parser, SSRF guard verified |
| Brain | `PermissionBroker` (4 tiers + Balanced/Strict) | 2 | Tested | Unit-verified approval gating & policy enforcement |
| Brain | Persistent `TaskManager` lifecycle & API | 2 | Tested | Draft, list, cancel, delete, invalid-ID 400 verified |
| Brain | `IntentProcessor`, `Planner` & `VerificationService` | 2 | Implemented | Structured Gemini JSON schemas; requires `GEMINI_API_KEY` |
| Brain | Tasks workspace UI, approvals & artifact downloads | 2 | Implemented | Live polling, step inspection, audit logs, downloads |
| Desktop | Windows Desktop Agent & Tauri | 3 | Planned | Requires local paired executable |
| Multi-Model | OpenAI / Claude / Grok adapters | 4 | Planned | Uses `ModelProvider` boundary |
| Memory | Long-term editable memory | 5 | Planned | Separated from raw chat history |
| Integrations | Google Workspace OAuth & MCP | 8 | Planned | Minimum-scope OAuth |
| Voice | Gemini Live API push-to-talk | 9 | Planned | Dedicated Live model |
| Automations | Durable scheduled workflows | 10 | Planned | Requires persistent job queue |
