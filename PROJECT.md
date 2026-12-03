# PROJECT JARVIS

## Overview

JARVIS is a customizable, desktop-first personal AI operating assistant designed as one connected interface across intelligence providers, specialist agents, persistent memory, task orchestration, and future Windows desktop automation.

**Core Philosophy:** One assistant. One interface. One connected system. Multiple intelligence providers. The ability to actually get things done.

## Current Milestone

- **Active Phase:** Phase 0 (Foundation) + Phase 1 (Web Assistant) + Phase 2 (The JARVIS Brain)
- **Primary Runtime:** Web preview (`React 19` + `TypeScript` + `Express` + `@google/genai` server-side)
- **Primary Model:** `gemini-4-hydrogen` (via server-side `@google/genai` SDK)
- **Target Desktop Path:** Future packaging via Tauri + separate local Windows Desktop Agent

## Non-Negotiable Principles

1. **Progressive Delivery:** Build and verify one phase at a time without faking unbuilt capabilities.
2. **Truthful State:** Only mark providers, agents, or local controls as active when genuinely configured and tested.
3. **Server-Side Secrets:** API keys (`GEMINI_API_KEY`) never leave the Node.js server.
4. **Security Before Autonomy:** Future local OS control and external integrations require explicit permissions, allowlists, and user approval gates.
5. **Approachable Design:** Clean, calm, customizable desktop productivity UI without neon clutter or fake telemetry.
