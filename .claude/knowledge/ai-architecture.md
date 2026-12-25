# AI Architecture

> No application AI is implemented at bootstrap. AI opponents are optional
> (Phase 9).

## Separation of concerns
Claude development assistance (this framework) is separate from any runtime
application AI. Budgets and models are tracked independently.

## If AI is added
- Use cheapest suitable model via `.claude/cost/model-routing.md`.
- No LLM calls for deterministic game mechanics (rules/movement/turns are code).
- Track usage in `.claude/cost/usage-ledger.md`.
- Never expose API keys in client code.

## Cost target
$2 max development API usage.
