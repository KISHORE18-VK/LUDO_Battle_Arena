"""Unit tests for the dice domain component."""

from app.game_engine.dice import Dice, DiceRoll


def test_dice_roll_is_within_range():
    dice = Dice(seed=42)
    for _ in range(100):
        roll = dice.roll()
        assert 1 <= roll.value <= 6
        assert roll.sides == 6


def test_dice_is_deterministic_with_seed():
    a = Dice(seed=123)
    b = Dice(seed=123)
    assert [r.value for r in a.roll_many(10)] == [r.value for r in b.roll_many(10)]


def test_different_seeds_produce_different_sequences():
    a = Dice(seed=1)
    b = Dice(seed=2)
    assert [r.value for r in a.roll_many(20)] != [r.value for r in b.roll_many(20)]


def test_reseed_makes_sequence_repeatable():
    dice = Dice(seed=1)
    first = [r.value for r in dice.roll_many(5)]
    dice.reseed(1)
    second = [r.value for r in dice.roll_many(5)]
    assert first == second


def test_invalid_sides_raises():
    with __import__("pytest").raises(ValueError):
        Dice(sides=1)
