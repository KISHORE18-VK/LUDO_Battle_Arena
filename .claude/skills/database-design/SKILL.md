---
name: database-design
description: Design MongoDB schema, connection management, and data-access layer.
---

# Skill: Database Design

Purpose: Design and implement the data layer for Ludo Battle Arena.

When to use: Collections, schema, connection management, migrations.

Steps:
1. Read rule 06 (database).
2. Design collections: users, players, games, rooms, moves, leaderboard.
3. Document schema in `.claude/knowledge/database-schema.md`.
4. Implement connection from `MONGODB_URL` env var.
5. Run migrations via `.claude/workflows/database-migration.md`.

Constraint: Never claim MongoDB works unless an actual connection has been tested. No Redis without demonstrated requirement.
