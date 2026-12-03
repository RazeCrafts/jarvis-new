# JARVIS Test Plan

## Phase 1 Verification Checklist

1. **Build & Type Checking**
   - Run `npm run lint` (`tsc --noEmit`) with zero TypeScript errors.
   - Run `npm run build` (`vite build`) with zero bundle errors.
2. **Server & Persistence API**
   - Verify `GET /api/health` returns server status.
   - Verify `GET /api/settings` and `PUT /api/settings` persist theme, accent, density, and assistant behavior across server/browser reloads.
   - Verify `POST /api/conversations`, `GET /api/conversations`, `PATCH /api/conversations/:id`, and `DELETE /api/conversations/:id` persist to `./data/jarvis-db.json` and reject invalid IDs (`400`).
3. **Gemini 4 Hydrogen Streaming**
   - Verify `POST /api/assistant/stream` streams real tokens over SSE when `GEMINI_API_KEY` is configured, and returns a structured, actionable error event if missing/invalid.
   - Verify clicking **Stop** aborts the SSE stream immediately and preserves the partial response.
4. **UI & Customization**
   - Verify Dark, Light, and System theme switching renders with high contrast and zero inverted/broken styles.
   - Verify Accent color and Density changes apply immediately and persist.
   - Verify Home quick actions launch real Assistant conversations.
   - Verify Sidebar collapse/expand and mobile drawer behavior.
