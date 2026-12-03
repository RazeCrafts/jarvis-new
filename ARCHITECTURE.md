# JARVIS Architecture

## 1. High-Level Layering

JARVIS separates the UI, API gateway, AI provider layer, persistence layer, and future local desktop agent behind clean TypeScript interfaces.

```text
┌──────────────────────────────────────────────────────────┐
│                 Frontend (React + Vite)                  │
│  Home · Assistant · Tasks* · Automations* · Connections  │
│  Files* · Settings  │  Theme/Density Engine · SSE Client │
└────────────────────────────┬─────────────────────────────┘
                             │ HTTP / SSE (/api/*)
┌────────────────────────────▼─────────────────────────────┐
│              Backend Server (Express + Node)             │
│  API Routes · Validation · Model Provider Interface      │
│  Orchestrator Boundary* · Permission Broker Boundary*    │
└──────────┬───────────────────────────────────┬───────────┘
           │                                   │
┌──────────▼──────────────┐       ┌────────────▼───────────┐
│   AI Provider Layer     │       │   StorageAdapter Layer │
│  - GeminiProvider       │       │  - FileStorageAdapter  │
│    (gemini-4-hydrogen)  │       │    (./data/jarvis.json)│
│  - Future: OpenAI,      │       │  - Future: Firestore   │
│    Claude, Grok, Local  │       │  - Future: SQLite      │
└─────────────────────────┘       └────────────────────────┘

* Starred modules define architectural boundaries in Phase 0/1
  and become active execution engines in Phase 2+.
```

## 2. Core Interfaces (`src/shared/types.ts`)

- **`Conversation` & `Message`**: Strongly typed conversation threads with real model attribution (`model`, `providerId`), latency, and streaming states.
- **`UserSettings`**: Appearance (`theme`, `accentColor`, `density`, `sidebarCollapsed`, `avatarStyle`), Assistant Behavior (`assistantName`, `communicationStyle`, `reasoningLevel`, `customInstructions`), and Home Layout (`homeWidgets`).
- **`ModelProvider` (`src/server/providers/ModelProvider.ts`)**: Common server interface (`id`, `name`, `isConfigured()`, `healthCheck()`, `streamChat()`). Phase 1 implements `GeminiProvider`; future phases add OpenAI, Anthropic, xAI, and local adapters without modifying UI components.
- **`StorageAdapter` (`src/server/storage/StorageAdapter.ts`)**: Async CRUD interface for conversations, messages, settings, and future tasks/audit logs. Phase 1 uses `FileStorageAdapter` (atomic JSON persistence on disk). Designed for drop-in replacement by `SqliteStorageAdapter` (Tauri desktop) or `FirestoreStorageAdapter` (cloud sync when Firebase provisioning is enabled).

## 3. Future Execution Environments

1. **Central JARVIS Backend (Active in Phase 1):** Handles AI orchestration, streaming, conversation persistence, and API integrations.
2. **Windows Desktop Agent (Planned — Phase 3):** Separate paired local service communicating over authenticated channels, enforcing tool allowlists, UI Automation preference, and emergency stop controls.
3. **Desktop Packaging (Planned — Phase 3+):** Tauri wrapper around the existing React frontend, connecting to the local agent and central backend.

## 4. Environment Capabilities Inspection

- Runtime: Node.js `v22.23.5`, Express `4.21.2`, Vite `8.3.0`, React `19.0.1`, `@google/genai` `2.32.0`.
- Cloud Database: Firebase provisioning UI confirmation was unavailable in the current session, so persistence uses the server-side `FileStorageAdapter` (`./data/jarvis-db.json`) while keeping `StorageAdapter` decoupled for Firestore or SQLite later.
- Local OS Control: Unavailable in browser preview; clearly labeled as planned for the Phase 3 Windows Desktop Agent.
