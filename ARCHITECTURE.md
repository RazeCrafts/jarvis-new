# JARVIS Architecture

## 1. High-Level Layering

JARVIS separates the UI, API gateway, Brain orchestrator, tool layer, AI provider layer, persistence layer, and future local desktop agent behind clean TypeScript interfaces.

```text
┌──────────────────────────────────────────────────────────────┐
│                   Frontend (React + Vite)                    │
│  Home · Assistant · Tasks · Automations* · Connections       │
│  Files* · Settings  │  Theme/Density Engine · SSE + Task UI  │
└──────────────────────────────┬───────────────────────────────┘
                               │ HTTP / SSE (/api/*)
┌──────────────────────────────▼───────────────────────────────┐
│                Backend Server (Express + Node)               │
│  API Routes · Validation · IntentProcessor · Planner         │
│  TaskManager · PermissionBroker · VerificationService        │
├──────────────────┬───────────────────────┬───────────────────┤
│  ToolRegistry    │   AI Provider Layer   │ StorageAdapter    │
│  - Workspace     │  - GeminiProvider     │ - FileStorage     │
│  - Safe Math     │    (gemini-4-hydrogen)│   (./data/        │
│  - Public Fetch  │  - Future: OpenAI,    │    jarvis-db.json)│
│  - Artifacts     │    Claude, Grok       │ - Future: SQLite, │
│  - Synthesis     │                       │   Firestore       │
└──────────────────┴───────────────────────┴───────────────────┘

* Starred modules remain planned for later phases.
```

## 2. Core Modules

- **`src/shared/types.ts`**: Shared TypeScript contracts for conversations, `UserSettings` (including `approvalMode`), `TaskRecord`, `TaskStep`, `TaskArtifact`, `TaskExecutionLog`, `TaskVerificationResult`, `ToolInfo`, and `IntentAnalysis`.
- **`src/server/providers/ModelProvider.ts` & `GeminiProvider.ts`**: Server-side AI interface supporting streaming chat (`streamChat`), structured planning/verification (`generateJson`), and reasoning (`generateText`) via `gemini-4-hydrogen`.
- **`src/server/tools/ToolRegistry.ts` & `builtinTools.ts`**: Unified tool registration and safe server-side tools (`workspace_inspect_conversations`, `workspace_read_conversation`, `web_fetch_url` with SSRF blocking, `code_math_evaluate` recursive-descent math parser, `llm_analyze_synthesize`, `workspace_create_artifact`, and `workspace_save_conversation`).
- **`src/server/brain/`**:
  - `IntentProcessor.ts`: Classifies requests into `conversation` vs `task`.
  - `Planner.ts`: Generates 2–5 step plans bound strictly to registered tools.
  - `PermissionBroker.ts`: Enforces `read_only`, `prepare_only`, `approved_execution`, and `explicit_confirmation` tiers with `balanced` vs `strict` policies.
  - `VerificationService.ts`: Checks step completion, non-empty outputs, deliverable integrity, and goal satisfaction before marking a task `completed`.
  - `TaskManager.ts`: Coordinates lifecycle transitions (`draft`, `planned`, `waiting_for_approval`, `running`, `paused`, `completed`, `failed`, `cancelled`), cooperative pause/cancel, startup recovery of interrupted `running` tasks, and persistent audit logs.
- **`src/server/storage/StorageAdapter.ts` & `FileStorageAdapter.ts`**: Atomic JSON persistence for settings, conversations, and tasks, ready for drop-in Firestore or SQLite adapters.

## 3. Future Execution Environments

1. **Central JARVIS Backend (Active in Phase 1 & Phase 2):** Handles AI orchestration, streaming, task planning, permission gates, verification, and persistent storage.
2. **Windows Desktop Agent (Planned — Phase 3):** Separate paired local service communicating over authenticated channels, enforcing tool allowlists, UI Automation preference, and emergency stop controls.
3. **Desktop Packaging (Planned — Phase 3+):** Tauri wrapper around the existing React frontend.
