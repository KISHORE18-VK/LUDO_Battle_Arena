# Acceptance Criteria

A feature or phase is considered complete only when:

1. Code is implemented in the correct layer (domain → application → interface → infrastructure).
2. Tests exist for meaningful functionality and all pass (`make test`).
3. No duplicated functionality exists.
4. No secrets are committed.
5. Documentation (README, docs/, .claude/knowledge/) is updated.
6. Memory (PROGRESS.md, TASKS.md, DECISIONS.md) is updated.
7. Code review (code-reviewer agent) approves.
8. No unverified success claims (backend starts, tests pass, connectivity verified if claimed).

## Release gate
All acceptance criteria met + `/security-check` passes + `/audit` reports no critical gaps.
