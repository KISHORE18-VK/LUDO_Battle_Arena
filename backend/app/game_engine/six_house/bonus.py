"""Centralized bonus evaluation and single-bonus stacking policy.

Sources (all recorded when they qualify):
``SIX``, ``OPPONENT_CAPTURE``, ``FRIENDLY_FIRE_CAPTURE``, ``FINISH``.

Exactly one additional roll is granted per resolved action when at least one
source qualifies.  Priority for the primary source is ``SIX -> CAPTURE ->
FINISH`` where both capture sources belong to the CAPTURE category.  The same
scheduled player keeps the bonus roll inside the same opportunity.  A team
that completes victory on the action receives no further roll (the engine
passes ``team_completed=True``).
"""

from __future__ import annotations

from dataclasses import dataclass

from .models import BonusPrimary, BonusSource, CaptureKind


@dataclass(frozen=True)
class BonusEvaluation:
    dice_value: int
    captured_opponents: int
    captured_teammates: int
    finished_token: bool
    team_completed: bool
    sources: tuple[BonusSource, ...]
    primary: BonusPrimary | None
    granted: bool

    def to_dict(self) -> dict:
        return {
            "dice_value": self.dice_value,
            "captured_opponents": self.captured_opponents,
            "captured_teammates": self.captured_teammates,
            "finished_token": self.finished_token,
            "team_completed": self.team_completed,
            "sources": [s.value for s in self.sources],
            "primary": self.primary.value if self.primary else None,
            "granted": self.granted,
        }


def evaluate_bonus(
    *,
    dice_value: int,
    capture_kinds: list[CaptureKind] | tuple[CaptureKind, ...],
    finished_token: bool,
    team_completed: bool,
) -> BonusEvaluation:
    """Evaluate bonus sources and apply the single-extra-roll policy."""
    captured_opponents = sum(1 for k in capture_kinds if k == CaptureKind.OPPONENT)
    captured_teammates = sum(1 for k in capture_kinds if k == CaptureKind.FRIENDLY_FIRE)

    sources: list[BonusSource] = []
    if dice_value == 6:
        sources.append(BonusSource.SIX)
    if captured_opponents > 0:
        sources.append(BonusSource.OPPONENT_CAPTURE)
    if captured_teammates > 0:
        sources.append(BonusSource.FRIENDLY_FIRE_CAPTURE)
    if finished_token:
        sources.append(BonusSource.FINISH)

    if BonusSource.SIX in sources:
        primary = BonusPrimary.SIX
    elif captured_opponents > 0 or captured_teammates > 0:
        primary = BonusPrimary.CAPTURE
    elif finished_token:
        primary = BonusPrimary.FINISH
    else:
        primary = None

    # One bonus per resolved action; a completed/winning team gets no more actions.
    granted = bool(sources) and not team_completed
    return BonusEvaluation(
        dice_value=dice_value,
        captured_opponents=captured_opponents,
        captured_teammates=captured_teammates,
        finished_token=finished_token,
        team_completed=team_completed,
        sources=tuple(sources),
        primary=primary,
        granted=granted,
    )
