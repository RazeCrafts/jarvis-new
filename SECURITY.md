# JARVIS Security Model & Policies

## Current Safeguards (Phase 0 & Phase 1)

1. **Server-Side Credential Isolation:** `GEMINI_API_KEY` is read exclusively from `process.env.GEMINI_API_KEY` on the Node.js server. No API keys are sent to or entered in the browser UI.
2. **Input Validation & Bounds:** All `/api/*` endpoints validate payload shapes, string lengths, enum values, and conversation IDs (`^[a-zA-Z0-9_-]+$`).
3. **Filesystem Confinement:** The `FileStorageAdapter` resolves storage paths strictly inside the designated `./data` directory with canonical boundary checks.
4. **Safe Content Rendering:** Assistant markdown responses are parsed into React elements without `dangerouslySetInnerHTML`, `innerHTML`, or unsafe `javascript:`/`data:` URLs.
5. **Stream Cancellation:** Client disconnects and user Stop actions abort upstream generation requests cleanly.

## Future Security Boundaries (Phase 2+)

1. **Permission Levels:** Read-only -> Prepare-only -> Approved execution -> Explicit confirmation for consequential actions (emails, deletions, system commands).
2. **Untrusted Content Isolation:** Emails, webpages, and retrieved documents are treated strictly as untrusted data to defend against prompt injection.
3. **Windows Desktop Agent Boundaries:** Paired device authentication, strict tool allowlist, isolated code execution, visible control indicator, and immediate emergency stop.
