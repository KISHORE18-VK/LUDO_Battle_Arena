# Rule 03 — Code Quality

## Formatting & style
- Python: follow PEP 8, type hints on all public functions, docstrings for
  modules and public APIs.
- TypeScript: strict mode, explicit return types, no `any` where avoidable.

## Naming
- Python: `snake_case` for modules/functions/variables, `PascalCase` for
  classes, `UPPER_CASE` for constants.
- TypeScript: `camelCase` for variables/functions, `PascalCase` for
  components/types.

## File size
Aim for < 300 lines per file. Split when exceeded.

## Comments
Explain *why*, not *what*. Keep docstrings up to date.

## Linting
- Backend: ruff (optional at bootstrap).
- Frontend: ESLint + TypeScript strict.
