# Rule 17 — Documentation

## Where docs live
- `docs/` — engineering docs (architecture, API, database, game-design,
  security, deployment).
- `.claude/knowledge/` — durable knowledge consumed by agents.
- `.claude/memory/` — working state (tasks, progress, decisions).

## Keep current
When architecture or code changes materially, update the relevant knowledge
and memory files in the same session.

## No stale docs
Outdated documentation is worse than none. Review docs each release.
