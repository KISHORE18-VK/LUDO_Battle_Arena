# Token Optimization

## Principles
- Minimal context transmission: send only relevant files, not the whole repo.
- No repeated repository-wide analysis; cache findings in memory.
- Bounded retries and request timeouts on LLM calls.
- Load only relevant rules/skills/agents per task (progressive disclosure).

## Techniques
- Summarize long outputs before re-sending.
- Reference files by path instead of re-pasting content.
- Use local analysis (grep/read) instead of LLM where possible.
