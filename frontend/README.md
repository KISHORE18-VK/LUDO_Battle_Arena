# Ludo Battle Arena Frontend

React + TypeScript client for the Ludo Battle Arena game server.

## Getting started

### Prerequisites

- Node.js 18+ and npm (NOT installed in this environment yet — see note below)

### Install dependencies

```bash
cd frontend
npm install
```

### Configure

Vite loads `.env.development` for local development and `.env.production` for
production builds. The committed files contain only public API endpoints. Copy
`.env.example` when configuring another environment, and never put backend
secrets in a `VITE_` variable.

### Run the development server

```bash
cd frontend
npm run dev
```

The app will be available at `http://localhost:5173`.

### Deploy to Cloudflare Pages

- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Build output directory: `dist`
- Set `VITE_API_BASE_URL=https://ludo-battle-arena.onrender.com`
- Set `VITE_WS_BASE_URL=wss://ludo-battle-arena.onrender.com`

After Pages assigns the permanent site domain, add that exact origin to
`CORS_ORIGINS` in Render and redeploy the backend. Use the `.trycloudflare.com`
origin only while testing a specific temporary tunnel.

### Run tests

```bash
cd frontend
npm run test
```

### Build for production

```bash
cd frontend
npm run build
```

## Project structure

```
frontend/
  index.html            # Vite entry HTML
  src/main.tsx          # React entry point
  src/app/App.tsx       # Root app shell
  src/styles/           # Global styles
  src/types/            # Domain types
  src/services/         # API service layer
  src/store/            # Client state store
  src/hooks/            # Custom React hooks
  src/components/       # Shared UI components
  src/features/         # Feature domains (auth, lobby, game, profile, leaderboard)
  src/tests/            # Test setup
package.json
tsconfig.json
vite.config.ts
```

## Notes

- Node.js is required to run the frontend. It was not detected in this
  environment at bootstrap; install Node 18+ to run `npm install` / `npm run
  dev`. The backend (Python/FastAPI) is fully runnable without Node.
