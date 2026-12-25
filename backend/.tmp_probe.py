import json
from app.game_engine.six_house import ArenaEngine, TurnPhase, ScriptedDice
from app.game_engine.six_house.scenarios import make_teams


def choose_option(option):
    return (
        1 if option.finishes else 0,
        1 if option.enters_lane else 0,
        1 if option.captures else 0,
        option.to_progress if option.to_progress is not None else -1,
        -option.token_index,
    )


def replay(script):
    """Replay flat dice list through the pure engine with the shared policy."""
    engine = ArenaEngine(dice=ScriptedDice(list(script)))
    created = engine.create_match(
        match_id="probe", seed=7, teams=make_teams(composition=(1, 1))
    )
    state = created.state
    actions = 0
    while not state.is_complete:
        actor = state.current_player_id
        if state.phase == TurnPhase.AWAITING_ROLL:
            r = engine.roll_dice(state, actor)
            state = r.state
        else:
            options = engine.legal_moves(state)
            if not options:
                # auto-skip: call with any legal? skip_turn is explicit; engine auto-ends only on roll
                # simulate roll path for no legal move isn't possible here; bail
                return None, actions, "no legal moves at move phase"
            option = max(options, key=choose_option)
            r = engine.move_token(state, actor, option.token_index, option.route)
            state = r.state
        actions += 1
        if actions > 20000:
            return None, actions, "too long"
    return state, actions, "ok"


def probe(cycles, seed=7, max_actions=4000):
    """Cycles: {player_id: [dice cycle]}."""
    # First pass: run using a dynamic dice provider capturing values in consumed order.
    consumed = []
    engine = ArenaEngine()
    created = engine.create_match(match_id="probe", seed=seed, teams=make_teams(composition=(1, 1)))
    state = created.state
    idx = {pid: 0 for pid in cycles}
    actions = 0
    orig = engine.roll_dice

    def fake_roll(st, actor):
        cyc = cycles.get(actor, [1])
        val = cyc[idx[actor] % len(cyc)]
        idx[actor] += 1
        consumed.append((actor, val))
        # use scripted provider

    # Monkeypatch dice provider to emit chosen values one at a time.
    class DynDice:
        def __init__(self):
            self.values = []

        def next_value(self, engine, state):
            # not used
            raise NotImplementedError

    # simplest: directly drive engine._dice with a custom object having roll(state)
    from app.game_engine.six_house.dice import ScriptedDice as SD

    class FeedDice:
        def __init__(self):
            self.actor = None

        def roll(self, rng_state):
            actor = self.actor
            cyc = cycles.get(actor, [1])
            val = cyc[idx[actor] % len(cyc)]
            idx[actor] += 1
            consumed.append(val)
            return val, rng_state + 1

    feed = FeedDice()
    engine._dice = feed
    while not state.is_complete and actions < max_actions:
        actor = state.current_player_id
        if state.phase == TurnPhase.AWAITING_ROLL:
            feed.actor = actor
            r = engine.roll_dice(state, actor)
            state = r.state
        else:
            options = engine.legal_moves(state)
            option = max(options, key=choose_option)
            r = engine.move_token(state, actor, option.token_index, option.route)
            state = r.state
        actions += 1
    return state, actions, consumed


for alice_cycle, bob_cycle in [
    ([6, 6, 5], [1]),
    ([6, 5], [1]),
    ([6, 6, 5], [2]),
    ([6, 6, 5], [1, 1, 2]),
    ([6, 6, 4], [1]),
    ([6, 5, 6, 5], [1]),
    ([6, 6, 6, 5], [1]),
]:
    cycles = {"p1": alice_cycle, "p2": bob_cycle}
    st, actions, consumed = probe(cycles)
    print(alice_cycle, bob_cycle, "complete=", st.is_complete, "actions=", actions, "dice=", len(consumed), "winner=", st.placements[0].team_id if st.placements else None, "fin=", st.teams[0].finished_count, st.teams[1].finished_count)
