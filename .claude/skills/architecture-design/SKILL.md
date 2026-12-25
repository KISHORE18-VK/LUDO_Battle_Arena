---
name: architecture-design
description: Design system architecture, module boundaries, and Clean Architecture layering. Use for new modules, dependency changes, and cross-cutting design.
---

# Skill: Architecture Design

Purpose: Design and document system architecture following Clean Architecture and the project's core principles.

When to use: New module boundaries, technology changes, dependency additions, layering decisions.

Steps:
1. Read rule 00 (core principles) and rule 02 (architecture).
2. Confirm the dependency direction: infrastructure → application → domain.
3. Ensure the game engine remains framework-independent.
4. Document the design in `.claude/knowledge/architecture.md` and `docs/architecture/`.
5. Record the decision in `.claude/memory/DECISIONS.md`.
6. Review with the architect agent before implementing.

Constraint: No Kubernetes, Kafka, Redis, or microservices without a demonstrated requirement (rule 02, YAGNI).
