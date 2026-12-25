# Rule 19 — Deployment

## Local
`make backend-start` (uvicorn), `make frontend-dev` (Vite).

## Docker
`docker compose up --build` runs backend, frontend, MongoDB.

## Production (planned Phase 8)
Reverse proxy + TLS, secrets management, MongoDB backups, CI/CD.

## No K8s
No Kubernetes without demonstrated requirement.
