# Hook Design

## Purpose
Document how hooks integrate with the Claude Code engineering framework without
inventing unsupported events or settings.

## Supported hook lifecycle points
Claude Code supports hooks around:
- Tool invocations (pre-tool, post-tool)
- Command execution (pre-command, post-command)

## Rules
1. Only use hook events Claude Code actually supports. Do not invent events.
2. Hooks must not commit secrets or write credentials.
3. Hooks should be idempotent and fast.
4. Prefer configuration over code for hook behavior.

## Example (illustrative only — adapt to actual Claude Code hook schema)
A pre-command hook could validate that `.claude/memory/CURRENT_TASK.md` is
current before running `/implement`.

## Status
No hooks are actively configured at bootstrap. This directory is ready for
hook definitions when a supported need arises.
