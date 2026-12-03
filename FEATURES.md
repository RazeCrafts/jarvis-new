# JARVIS Feature Status Tracker

Status key: `Planned` | `In progress` | `Implemented` | `Tested` | `Blocked`

| Area | Feature | Phase | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Foundation | Architecture & phase documentation | 0 | Tested | Core specs and interfaces verified |
| Foundation | `ModelProvider` abstraction | 0 | Tested | Server-side provider interface |
| Foundation | `StorageAdapter` abstraction | 0 | Tested | `FileStorageAdapter` verified via API CRUD |
| UI Shell | Collapsible sidebar navigation | 1 | Implemented | Desktop & narrow viewport support |
| UI Shell | Dark / Light / System themes | 1 | Implemented | CSS variables + Tailwind v4 `@custom-variant dark` |
| UI Shell | Custom accent colors & density | 1 | Implemented | 5 accents, Comfortable/Compact density |
| Home | Command input & quick actions | 1 | Implemented | Launches real Assistant conversations |
| Home | Customizable Home widgets | 1 | Implemented | Toggle & reorder Home sections |
| Assistant | Real `gemini-4-hydrogen` streaming | 1 | Tested | Verified live SSE streaming & transient retry |
| Assistant | Stop generation & error recovery | 1 | Implemented | AbortController + partial text preservation |
| Assistant | Conversation persistence | 1 | Tested | Create, get, rename, delete, export verified |
| Connections | Live Gemini API health check | 1 | Tested | Verified live `/api/health/gemini` response |
| Settings | Assistant persona & reasoning depth | 1 | Tested | Settings persistence verified via `/api/settings` |
| Brain | Intent recognition & task planner | 2 | Planned | Interfaces documented |
| Desktop | Windows Desktop Agent & Tauri | 3 | Planned | Requires local paired executable |
| Multi-Model | OpenAI / Claude / Grok adapters | 4 | Planned | Uses `ModelProvider` boundary |
| Memory | Long-term editable memory | 5 | Planned | Separated from raw chat history |
| Integrations | Google Workspace OAuth & MCP | 8 | Planned | Minimum-scope OAuth |
| Voice | Gemini Live API push-to-talk | 9 | Planned | Dedicated Live model |
| Automations | Durable scheduled workflows | 10 | Planned | Requires persistent job queue |
