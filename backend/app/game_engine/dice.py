"""Dice generation for the Ludo game engine.

Dice generation is *controlled random*: a :class:`Dice` instance can be
constructed with an explicit seed so that game simulations are deterministic
and reproducible. This is essential for unit tests, replays and any future
server-authoritative anti-cheat logic.

The engine does not decide *when* to roll; it only generates the roll value.
Roll timing and turn gating live in :class:`app.game_engine.turn_manager.TurnManager`.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Final


@dataclass(frozen=True)
class DiceRoll:
    """The result of a single dice roll."""

    value: int
    sides: int

    @property
    def is_six(self) -> bool:
        return self.value == self.sides


class Dice:
    """Generates dice rolls.

    ``rng`` is a :mod:`random.Random` instance. When a ``seed`` is supplied the
    sequence is deterministic, which makes game simulations reproducible.
    """

    def __init__(self, sides: int = 6, seed: int | None = None, rng: random.Random | None = None) -> None:
        if sides < 2:
            raise ValueError("dice must have at least 2 sides")
        self.sides: Final = sides
        self._rng: Final = rng if rng is not None else random.Random(seed)

    def roll(self) -> DiceRoll:
        """Return a single random dice roll."""
        value = self._rng.randint(1, self.sides)
        return DiceRoll(value=value, sides=self.sides)

    def roll_many(self, count: int) -> list[DiceRoll]:
        """Return ``count`` dice rolls."""
        if count < 0:
            raise ValueError("count must be non-negative")
        return [self.roll() for _ in range(count)]

    def reseed(self, seed: int) -> None:
        """Re-seed the underlying RNG (mostly useful in tests)."""
        self._rng.seed(seed)
