"""Game engine tests."""

from app.game_engine.dice import Dice


def test_engine_imports():
    dice = Dice(seed=1)
    assert dice.roll().value >= 1
