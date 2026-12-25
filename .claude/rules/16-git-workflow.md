# Rule 16 — Git Workflow

## Branching
- `main` is protected and deployable.
- Feature branches: `feature/<ticket>-short-description`.
- Bugfix branches: `fix/<ticket>-short-description`.

## Commits
Conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`,
`chore:`. One logical change per commit.

## PRs
- PR required to merge to `main`.
- PR must pass tests and include docs/memory updates when relevant.
- Code reviewer approves before merge.

## No secrets
Pre-commit guard: never commit `.env` or real secrets.
