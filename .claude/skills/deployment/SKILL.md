---
name: deployment
description: Deploy via Docker Compose, manage environments, and operate the Makefile targets.
---

# Skill: Deployment

Purpose: Deploy and operate Ludo Battle Arena.

When to use: Local dev startup, Docker Compose, environment config, production prep.

Steps:
1. Read rule 19 (deployment).
2. Local backend: `make backend-start` (uvicorn).
3. Local frontend: `make frontend-dev` (needs Node).
4. All services: `docker compose up --build`.
5. Validate docker-compose syntax before claiming it works.
6. Production (Phase 8): reverse proxy + TLS, secrets, backups.

Constraint: No Kubernetes without demonstrated requirement.
