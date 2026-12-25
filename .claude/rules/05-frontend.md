# Rule 05 — Frontend

## Stack
React 18 + TypeScript + Vite. Strict TypeScript.

## Entry
`frontend/src/main.tsx` → `frontend/src/app/App.tsx`.

## Layers
`types/` → `services/` → `store/` → `features/` → `components/` → `app/`.

## API service
`src/services/api.ts` — thin `fetch` wrapper. Base URL from
`VITE_API_BASE_URL`. No secrets stored.

## State
`src/store/` — observable store. One slice per feature as implemented.

## Styling
CSS modules / plain CSS in `src/styles/`. CSS variables for theme.

## Testing
Vitest + jsdom. Tests in `src/tests/` and alongside components.

## Node requirement
Frontend requires Node 18+; not runnable at bootstrap until Node is installed.
