"""Dice sources for authoritative matches and deterministic simulations.

New online matches use :class:`ProductionDiceSource`, a stateless,
cryptographically secure source. :class:`EngineDice` preserves the persisted
SplitMix64 stream for legacy matches and deterministic simulations. Tests may
inject :class:`ScriptedDice`; the API never accepts a client-supplied result.
"""

from __future__ import annotations

import secrets
from typing import Iterable, Protocol

from .errors import DiceSourceError

MASK64 = (1 << 64) - 1
LEGACY_DICE_RNG_VERSION = 1
SECURE_DICE_RNG_VERSION = 2
CURRENT_DICE_RNG_VERSION = SECURE_DICE_RNG_VERSION
_GOLDEN_GAMMA = 0x9E3779B97F4A7C15
_MIX1 = 0xBF58476D1CE4E5B9
_MIX2 = 0x94D049BB133111EB


def splitmix64(state: int) -> tuple[int, int]:
    """Advance the SplitMix64 generator, returning ``(output, new_state)``."""
    state = (state + _GOLDEN_GAMMA) & MASK64
    z = state
    z = ((z ^ (z >> 30)) * _MIX1) & MASK64
    z = ((z ^ (z >> 27)) * _MIX2) & MASK64
    z = (z ^ (z >> 31)) & MASK64
    return z, state


def initial_rng_state(seed: int) -> int:
    """Deterministic gameplay RNG state derived from the match seed."""
    return (int(seed) ^ 0xD1CE4B0A5EED1234) & MASK64


def setup_rng_state(seed: int) -> int:
    """Separate deterministic stream for match setup (order / tie-break)."""
    return (int(seed) + 0x51A7E5EED5EED) & MASK64


def roll_die(state: int) -> tuple[int, int]:
    output, new_state = splitmix64(state)
    return int(output % 6) + 1, new_state


class DiceSource(Protocol):
    """Protocol for dice generation used by the engine."""

    def roll(self, rng_state: int) -> tuple[int, int]:
        """Return ``(die_value_1_to_6, new_rng_state)``."""


class ProductionDiceSource:
    """Stateless CSPRNG source for new authoritative online matches.

    ``secrets.randbelow`` uses rejection sampling, so mapping to a d6 is
    uniform without modulo bias. No generator state or seed is stored.
    """

    stateful = False

    def roll(self, rng_state: int) -> tuple[int, int]:
        return secrets.randbelow(6) + 1, rng_state


class EngineDice:
    """Legacy deterministic source retained for old matches and simulations."""

    def roll(self, rng_state: int) -> tuple[int, int]:
        value, new_state = roll_die(rng_state)
        if not 1 <= value <= 6:  # pragma: no cover - defensive
            raise DiceSourceError(f"Dice source produced invalid value {value}")
        return value, new_state


class ScriptedDice:
    """Test dice source returning a fixed script of values in order."""

    def __init__(self, values: Iterable[int]) -> None:
        self._values = [int(v) for v in values]
        self._cursor = 0
        for value in self._values:
            if not 1 <= value <= 6:
                raise DiceSourceError(f"Scripted dice values must be in 1..6, got {value}")

    def roll(self, rng_state: int) -> tuple[int, int]:
        if self._cursor >= len(self._values):
            raise DiceSourceError("Scripted dice exhausted")
        value = self._values[self._cursor]
        self._cursor += 1
        return value, (rng_state + 1) & MASK64

    @property
    def remaining(self) -> int:
        return len(self._values) - self._cursor
