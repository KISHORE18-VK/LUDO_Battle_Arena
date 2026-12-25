---
name: architecture-change
description: Workflow for significant architectural changes: architect approval, plan, implement across layers, update docs/knowledge.
---

# Workflow: architecture-change

Steps:
1. Consult architect agent; read rule 02 (architecture).
2. `/plan` — define new boundaries, dependency direction, migration impact.
3. Implement across domain → application → interface → infrastructure layers.
4. Update `.claude/knowledge/architecture.md` and `docs/architecture/`.
5. Update `.claude/memory/DECISIONS.md` with the architectural decision.
6. `/test` and `/review`.
7. `/checkpoint`.

Exit criteria: Architect approves, tests pass, docs/knowledge updated.
