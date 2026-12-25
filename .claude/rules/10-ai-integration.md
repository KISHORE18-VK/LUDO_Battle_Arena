# Rule 10 — AI Integration

## Separation of concerns
Claude development assistance (this framework) is separate from any runtime
application AI. No application AI is planned at bootstrap.

## Cost
No LLM calls for deterministic game mechanics. If AI opponents are added later
(Phase 9), use the cheapest suitable model and route via `.claude/cost/`.

## No credentials
Never expose API keys in client code or commit them.
