---
name: ai-development
description: Integrate application AI (optional Phase 9) with cost control and model routing; separate from Claude development assistance.
---

# Skill: AI Development

Purpose: Integrate runtime application AI safely and cheaply.

When to use: AI opponents or AI features (optional Phase 9 only).

Steps:
1. Read rule 10 (AI integration) and rule 18 (cost optimization).
2. Use cheapest suitable model via `.claude/cost/model-routing.md`.
3. No LLM calls for deterministic game mechanics.
4. Track usage in `.claude/cost/usage-ledger.md`.
5. Never expose credentials/API keys in client code.

Constraint: Application AI is separate from Claude dev assistance. Not implemented at bootstrap.
