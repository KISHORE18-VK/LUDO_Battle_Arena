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


def choose_from_ack(legal_moves):
    return max(
        legal_moves,
        key=lambda m: (
            1 if m["finishes"] else 0,
            1 if m["enters_lane"] else 0,
            1 if m["captures"] else 0,
            m["to_progress"] if m["to_progress"] is not None else -1,
            -m["token_index"],
        ),
    )


def generate(cycles, seed=7, max_actions=4000):
    consumed = []
    engine = ArenaEngine()

    class FeedDice:
        def __init__(self):
            self.actor = None

        def roll(self, rng_state):
            actor = self.actor
            cyc = cycles[actor]
            val = cyc[idx[actor] % len(cyc)]
            idx[actor] += 1
            consumed.append(val)
            return val, rng_state + 1

    idx = {pid: 0 for pid in cycles}
    feed = FeedDice()
    engine._dice = feed
    created = engine.create_match(match_id="probe", seed=seed, teams=make_teams(composition=(1, 1)))
    state = created.state
    actions = 0
    event_count = 3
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
        event_count += len(r.events)
    return state, actions, consumed, event_count


def replay(flat, seed=7, max_actions=4000):
    engine = ArenaEngine(dice=ScriptedDice(list(flat)))
    created = engine.create_match(match_id="probe", seed=seed, teams=make_teams(composition=(1, 1)))
    state = created.state
    actions = 0
    event_count = 3
    dice_seen = []
    while not state.is_complete and actions < max_actions:
        actor = state.current_player_id
        if state.phase == TurnPhase.AWAITING_ROLL:
            r = engine.roll_dice(state, actor)
            dice_seen.append(r.dice_value)
            state = r.state
        else:
            options = engine.legal_moves(state)
            option = max(options, key=choose_option)
            r = engine.move_token(state, actor, option.token_index, option.route)
            state = r.state
        actions += 1
        event_count += len(r.events)
    return state, actions, dice_seen, event_count, engine._dice.remaining


cycles = {"p1": [6, 6, 5], "p2": [2]}
st, actions, consumed, ev = generate(cycles, seed=7)
print("generated actions", actions, "dice", len(consumed), "events", ev, "winner", st.placements[0].team_id)
print("placements", [(p.place, p.team_id, p.method.value, p.finished_tokens, p.progress_score) for p in st.placements])
st2, actions2, dice_seen, ev2, remaining = replay(consumed, seed=7)
print("replay actions", actions2, "events", ev2, "remaining", remaining, "same", st2 == st, "dice_seen==consumed", dice_seen == consumed)
print("FLAT=" + json.dumps(consumed))
