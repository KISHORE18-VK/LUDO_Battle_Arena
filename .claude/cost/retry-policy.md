# Retry Policy

## LLM calls
- Maximum 3 retries on transient failure.
- Exponential backoff between retries.
- Request timeout: 30 seconds.
- Fail fast after retries exhausted; surface a clear error.

## Deterministic game mechanics
- No retries needed; implemented as pure code.
