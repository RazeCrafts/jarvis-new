# Changelog

## [0.2.0] - 2026-12-03

### Added (Phase 2 — The JARVIS Brain)
- **Brain Services (`src/server/brain/`):** `IntentProcessor`, `Planner`, `PermissionBroker`, `VerificationService`, and persistent `TaskManager` with cooperative pause/cancel, startup recovery, and audit logs.
- **Tool System (`src/server/tools/`):** `ToolRegistry` and 7 safe Phase 2 tools (`workspace_inspect_conversations`, `workspace_read_conversation`, `web_fetch_url`, `code_math_evaluate`, `llm_analyze_synthesize`, `workspace_create_artifact`, `workspace_save_conversation`).
- **Task & Brain API (`server.ts`):** `/api/tools`, `/api/brain/intent`, `/api/tasks`, `/api/tasks/:id/{plan,start,approve,pause,cancel}`, and `/api/tasks/:id/artifacts/:artifactId`.
- **Frontend Workspace (`TasksView.tsx` & integrations):** Full Tasks workspace with goal composer, filter tabs, step inspection, approval banners, real artifact downloads, and expandable audit logs; `Plan as Task` actions in Home & Assistant; `Active & Recent Tasks` Home widget; and `Task approval policy` (`balanced`/`strict`) in Settings.

## [0.1.0] - 2026-12-03

### Added (Phase 0 & Phase 1)
- **Phase 0:** Created `PROJECT.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `FEATURES.md`, `SECURITY.md`, `CHANGELOG.md`, and `TEST_PLAN.md`.
- **Backend:** Express server (`server.ts`), `ModelProvider` abstraction, `GeminiProvider` (`gemini-4-hydrogen` SSE streaming), `StorageAdapter` abstraction, and atomic `FileStorageAdapter`.
- **Frontend:** Collapsible desktop sidebar, Home command center with customizable widgets, Assistant workspace with real-time streaming and stop-generation, Connections health monitor, Settings personalization, and Planned previews.
