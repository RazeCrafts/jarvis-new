# JARVIS Security Model & Policies

## Current Safeguards (Phase 0, Phase 1 & Phase 2)

1. **Server-Side Credential Isolation:** `GEMINI_API_KEY` is read exclusively from `process.env.GEMINI_API_KEY` on the Node.js server. No API keys are sent to or entered in the browser UI.
2. **Input Validation & Bounds:** All `/api/*` endpoints validate payload shapes, string lengths, enum values, and conversation/task/artifact IDs (`^[a-zA-Z0-9_-]+$`).
3. **Filesystem Confinement:** `FileStorageAdapter` resolves storage paths strictly inside `./data` with canonical boundary checks.
4. **Safe Content Rendering:** Assistant markdown and task summaries are parsed into React elements without `dangerouslySetInnerHTML`, `innerHTML`, or unsafe `javascript:`/`data:` URLs.
5. **Permission Broker & Approval Gates:** All Phase 2 tools declare a `PermissionLevel` (`read_only`, `prepare_only`, `approved_execution`, `explicit_confirmation`). Consequential steps (`workspace_save_conversation`, or deliverable creation under `strict` mode) pause execution in `waiting_for_approval` until explicitly approved by the user.
6. **SSRF & Code-Execution Protection:**
   - `web_fetch_url` validates public HTTP/HTTPS schemes, blocks `localhost`/`.local`/`.internal` and private/loopback/link-local IP ranges via DNS resolution, enforces a 10s timeout and size cap, and labels retrieved content as untrusted external data.
   - `code_math_evaluate` uses a dedicated recursive-descent arithmetic parser — zero `eval`, `Function`, or shell execution.
7. **Execution Audit Trail & Recovery:** Every task state transition, approval decision, tool execution, and error is logged persistently, and interrupted `running` tasks transition safely to `paused` on server restart.

## Future Security Boundaries (Phase 3+)

1. **Windows Desktop Agent Boundaries:** Paired device authentication, strict tool allowlist, isolated code execution, visible control indicator, and immediate emergency stop.
2. **Least-Privilege OAuth:** Minimum-scope Google Workspace integrations with explicit approval before sending external communications.
