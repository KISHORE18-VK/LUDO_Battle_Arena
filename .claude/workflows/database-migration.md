---
name: database-migration
description: Workflow for database schema changes: design, migrate, verify connectivity, document.
---

# Workflow: database-migration

Steps:
1. Consult database-engineer agent; read rule 06 (database).
2. Design schema change; document in `.claude/knowledge/database-schema.md`.
3. Write migration script under `infrastructure/scripts/`.
4. Verify connectivity with an actual tested connection (never claim unverified).
5. Update data-access layer if needed.
6. `/test` (integration) and `/review`.
7. `/checkpoint`.

Exit criteria: Migration applies cleanly, connection verified, schema documented.
