# Rule 18 — Cost Optimization

## Target
$2 maximum for development API usage unless changed.

## Model selection
- Prefer open-source / local models.
- Cheapest suitable model for each task.
- No LLM for deterministic game mechanics (rules, movement, turn logic are
  code, not prompts).

## Context
- Minimal context transmission. No repository-wide analysis unless necessary.
- Bounded retries and request timeouts.

## Tracking
- Usage ledger in `.claude/cost/usage-ledger.md`.
- Review before each release.

## Separation
Claude dev assistance ≠ runtime application AI. Never conflate budgets.
