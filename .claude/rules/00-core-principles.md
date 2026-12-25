# Rule 00 — Core Principles

## Purpose
Establish the non-negotiable engineering principles for Ludo Battle Arena.

## Principles

1. **SOLID** — Single responsibility, open/closed, Liskov substitution,
   interface segregation, dependency inversion. Every module has one reason to
   change.
2. **DRY** — Don't repeat yourself. Extract shared logic into the `shared/`
   package or utility modules.
3. **KISS** — Keep it simple. Prefer the simplest solution that satisfies the
   acceptance criteria.
4. **YAGNI** — You aren't gonna need it. Do not build infrastructure (Kafka,
   Redis, Kubernetes, microservices) without a demonstrated requirement.
5. **Clean Architecture** — Separate domain (game engine), application, and
   infrastructure. The game engine must never import FastAPI, React or a DB
   driver.
6. **Testability** — Every meaningful behavior has a test. Business logic is
   pure and easy to unit-test.
7. **Security by design** — Secrets never in code; input validated; auth on
   every protected action; least privilege.
8. **Scalability & maintainability** — Stateless services, observable, easy to
   reason about.
9. **No unverified claims** — Never claim database connectivity or working
   features unless actually tested.
10. **Documentation stays current** — When architecture changes, update
    `.claude/knowledge/` and `docs/`.

## Enforcement
The code-reviewer and architect agents validate PRs against these principles.
