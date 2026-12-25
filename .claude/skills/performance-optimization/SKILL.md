---
name: performance-optimization
description: Optimize backend/frontend performance after measuring; avoid premature optimization.
---

# Skill: Performance Optimization

Purpose: Improve performance where measurement shows a bottleneck.

When to use: Slow endpoints, large bundles, high latency.

Steps:
1. Read rule 14 (performance).
2. Measure before optimizing (profiling, timing, bundle size).
3. Optimize the measured bottleneck only.
4. Keep game engine allocation-light and fast.
5. Re-test to confirm improvement.

Constraint: No premature optimization. No LLM for deterministic performance tuning.
