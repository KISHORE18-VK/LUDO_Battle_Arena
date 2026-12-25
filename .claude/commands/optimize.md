---
name: optimize
description: Optimize performance after measuring; avoid premature optimization.
---

# Command: /optimize

Purpose: Optimize a measured bottleneck.

Steps:
1. Read `.claude/rules/14-performance.md`.
2. Measure before optimizing (profiling, timing, bundle size).
3. Optimize only the measured bottleneck.
4. Re-test to confirm improvement.
5. Update `.claude/memory/PROGRESS.md`.

Constraint: No premature optimization. No LLM for deterministic performance tuning.
