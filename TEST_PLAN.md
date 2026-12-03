# JARVIS Test Plan

## Phase 1 & Phase 2 Verification Checklist

1. **Build & Type Checking**
   - Run `npm run lint` (`tsc --noEmit`) with zero TypeScript errors.
   - Run `npm run build` (`vite build`) with zero bundle errors.
2. **Server & Persistence API**
   - Verify `GET /api/health` reports `Phase 0 + Phase 1 + Phase 2` and storage metadata.
   - Verify `GET /api/settings` and `PUT /api/settings` persist theme, accent, density, `approvalMode`, and assistant behavior across reloads.
   - Verify `POST /api/conversations`, `GET /api/conversations`, `PATCH /api/conversations/:id`, and `DELETE /api/conversations/:id` persist to `./data/jarvis-db.json` and reject invalid IDs (`400`).
3. **Phase 2 Brain, Tools & Task Lifecycle**
   - Verify `GET /api/tools` returns all 7 registered tools with permission levels.
   - Verify `POST /api/tasks` (`autoPlan: false`), `GET /api/tasks`, `POST /api/tasks/:id/cancel`, and `DELETE /api/tasks/:id` persist and reject invalid IDs (`400`).
   - Verify `code_math_evaluate` parses expressions safely and `web_fetch_url` blocks localhost/private IPs (SSRF guard).
   - Verify `PermissionBroker` pauses `explicit_confirmation` steps and enforces `strict` vs `balanced` mode.
   - *(Requires `GEMINI_API_KEY`)* Verify end-to-end auto-planning, step execution, approval resume, `VerificationService` outcome summary, and artifact download.
4. **Gemini 4 Hydrogen Streaming**
   - *(Requires `GEMINI_API_KEY`)* Verify `POST /api/assistant/stream` streams real tokens over SSE and `Stop` aborts cleanly; verify unconfigured state returns structured `503` without fabricated responses.
5. **UI & Customization**
   - Verify Dark, Light, and System theme switching, accent colors, density, Home `Plan as Task` + `Active & Recent Tasks` widget, and Tasks workspace controls.
