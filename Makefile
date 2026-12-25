.PHONY: help backend-start backend-test frontend-install frontend-dev frontend-test test lint docker-up docker-down clean

help: ## Show this help message
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-22s\033[0m %s\n", $$1, $$2}'

# ------------------------------------------------------------------
# Backend
# ------------------------------------------------------------------
backend-start: ## Start the FastAPI backend (uvicorn)
	cd backend && python3 -m uvicorn app.main:app --reload --port 8000

backend-test: ## Run backend tests (pytest)
	cd backend && python3 -m pytest

backend-lint: ## Lint backend (if ruff available)
	cd backend && python3 -m ruff check app tests 2>/dev/null || echo "ruff not installed; skipping"

# ------------------------------------------------------------------
# Frontend
# ------------------------------------------------------------------
frontend-install: ## Install frontend dependencies
	cd frontend && npm install

frontend-dev: ## Start the frontend dev server (Vite)
	cd frontend && npm run dev

frontend-test: ## Run frontend tests (vitest)
	cd frontend && npm run test

frontend-lint: ## Lint frontend
	cd frontend && npm run lint

# ------------------------------------------------------------------
# Tests & quality
# ------------------------------------------------------------------
test: backend-test frontend-test ## Run all tests

lint: backend-lint frontend-lint ## Run all linters

# ------------------------------------------------------------------
# Docker
# ------------------------------------------------------------------
docker-up: ## Start all services with Docker Compose
	docker compose up --build

docker-down: ## Stop and remove Docker Compose services
	docker compose down

# ------------------------------------------------------------------
# Cleanup
# ------------------------------------------------------------------
clean: ## Remove caches and build artifacts
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name node_modules -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .pytest_cache -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name dist -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name build -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .vite -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.tsbuildinfo" -delete 2>/dev/null || true
	find . -type f -name ".DS_Store" -delete 2>/dev/null || true
