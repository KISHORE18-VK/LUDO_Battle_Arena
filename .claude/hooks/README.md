# Hooks

This directory documents hook design for the Claude Code engineering framework.

## Supported convention
Hooks are lifecycle hooks that run before/after Claude Code operations (e.g.,
before a tool call, after a command). Only well-documented, supported hook
events should be configured.

## Design principles
- Hooks must be declarative and version-controlled.
- No hook should make network calls or write secrets.
- Hooks are optional; the framework functions without them.

## Hook events (supported)
Claude Code supports hooks on tool invocation and command lifecycle points. Do
not invent unsupported events.

## Configuration
Hook configuration, when adopted, lives in `.claude/hooks/` and references
executable scripts or inline commands. Keep hooks minimal and auditable.
