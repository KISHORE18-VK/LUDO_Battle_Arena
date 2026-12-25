# Rule 01 — Project Context

## Project
Ludo Battle Arena — deterministic, server-authoritative multiplayer Ludo.

## Current state (bootstrap)
Repository foundation complete:
- Backend: FastAPI app factory, health endpoint, config/security/logging, game
  engine (board, dice, movement, rules, turn manager, state), 17 unit tests
  passing.
- Frontend: React + TypeScript + Vite shell, API service, store, types.
- Docs: multiplayer architecture, rules-pending-confirmation, roadmap.
- .claude framework: full (rules, agents, skills, commands, workflows,
  knowledge, memory, quality, cost, hooks).
- Config: docker-compose.yml, Makefile, .env.example, .gitignore, LICENSE.

## What is NOT yet implemented
Authentication, matchmaking, game rooms, WebSockets, leaderboard, MongoDB
connectivity, frontend game UI.

## Tech stack
Backend: Python + FastAPI. Frontend: React + TypeScript + Vite. Database:
MongoDB (planned). Realtime: WebSockets (planned). Game engine: pure Python.

## Constraints
- $2 max development API usage.
- No secrets committed.
- No unverified connectivity claims.
