# Ludo Battle Arena Backend

Deterministic, server-authoritative Ludo game server built with FastAPI.

## Getting started

### Prerequisites

- Python 3.10+
- pip

### Install dependencies

```bash
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
```

### Configure

Copy `backend/.env.example` to `backend/.env` and adjust values. Never commit
secrets:

```bash
cp .env.example .env
```

### Run the server

```bash
cd backend
python3 -m uvicorn app.main:app --reload --port 8000
```

Visit `http://localhost:8000/health` to confirm the server is running.

### Run tests

```bash
cd backend
python3 -m pytest
```

## Project structure

```
backend/
  app/            # Application source (FastAPI)
  app/main.py     # Application factory and entry point
  app/core/       # Config, security, logging
  app/api/        # API router assembly
  app/modules/    # Business modules (placeholders)
  app/game_engine/# Deterministic Ludo domain engine
  app/infrastructure/  # DB and WebSocket (placeholders)
  app/shared/     # Shared cross-cutting types
  tests/          # Unit, integration and game-engine tests
pyproject.toml    # Dependencies and test config
.env.example      # Environment variable template
```

## Architecture notes

- The game engine (`app/game_engine`) is independent of HTTP/UI frameworks.
- Database connectivity is NOT attempted at bootstrap; MongoDB is wired in a
  later phase once the data layer is implemented.
- Secrets are loaded from environment variables only.
