---
name: frontend-development
description: Develop frontend features: React + TypeScript + Vite components, features, API service, state, and frontend tests.
---

# Skill: Frontend Development

Purpose: Implement frontend functionality for Ludo Battle Arena.

When to use: Adding or modifying components, features, API service, store, or frontend tests.

Steps:
1. Read rule 05 (frontend).
2. Follow layering: types → services → store → features → components → app.
3. Consume API via `src/services/api.ts` (VITE_API_BASE_URL).
4. Manage state via `src/store/`.
5. Strict TypeScript; no `any` where avoidable.
6. Run `tsc --noEmit` and `npm run test` (vitest).

Constraint: Frontend requires Node 18+; not runnable at bootstrap until Node is installed. No secrets in client code.
