"""Find repeated defensive gadget placements and evaluate whether they last."""

from __future__ import annotations

import re
from collections import Counter, defaultdict

PLACED = frozenset({
    "trapwire", "spycam", "cyber-cage", "turret", "alarmbot", "nanoswarm",
    "trademark", "rendezvous", "razorvine", "shear", "sonic-sensor",
})

MIN_OTHER_AGENT_ROUNDS = 20
MIN_FOUND_AGENT_ROUNDS = 8
MIN_CHECK_AGENT_ROUNDS = 5
MIN_RATE = 0.40
MIN_GAP = 0.15
LIMIT = 3

SETUPS_TEST_KEYS = ("setups", "checks", "rounds", "all_checks", "repeated", "expected", "gone",
                    "frequent_checks", "frequent_repeated", "passed_top_checks",
                    "passed_top_repeated", "failed_top_checks", "failed_top_repeated")

Setup = tuple[str, str, str]


def _series_order(rounds: list[dict]) -> list[str]:
    by_series: dict[str, list[dict]] = defaultdict(list)
    for r in rounds:
        by_series[r["series"]].append(r)
    return sorted(by_series, key=lambda s: (
        min(r["date"] for r in by_series[s]),
        min(r.get("start", 0) for r in by_series[s]), str(s)))


def _agents(round_: dict) -> set[str]:
    return set(round_.get("agents", ()))


def _setups(round_: dict) -> set[Setup]:
    return set(round_.get("setups", ()))


def _counts(rounds: list[dict]) -> tuple[Counter, Counter]:
    played: Counter = Counter()
    repeated: Counter = Counter()
    for r in rounds:
        played.update(_agents(r))
        repeated.update(_setups(r))
    return repeated, played


def _other_counts(others: dict, key: Setup) -> tuple[int, int]:
    value = others.get(key, (0, 0))
    if isinstance(value, dict):
        return int(value.get("setups", value.get("rounds", 0))), int(
            value.get("agent_rounds", value.get("played", 0)))
    return int(value[0]), int(value[1])


def _plain_spot(spot: str) -> str:
    return re.sub(r" \(\d+\)$", "", spot)


def find_setups(rounds: list[dict], others: dict,
                found_series: set[str] | None = None) -> list[dict]:
    """Return up to three qualifying setup patterns for one team's defense rounds.

    Each input round has ``agents`` (agents played on defense) and ``setups``
    (unique ``(agent, ability, spot name)`` tuples). ``others`` maps the same
    tuple to ``(setup rounds, agent-played rounds)`` for all other teams.
    """
    if not rounds:
        return []
    order = _series_order(rounds)
    early = (set(order[:max(1, round(len(order) * 0.6))])
             if found_series is None else set(found_series))
    found_rounds = [r for r in rounds if r["series"] in early]
    check_rounds = [r for r in rounds if r["series"] not in early]
    found_counts, found_played = _counts(found_rounds)
    check_counts, check_played = _counts(check_rounds)
    keys = set(found_counts) | set(check_counts)
    eligible = []
    for key in keys:
        agent, ability, spot = key
        f_n, c_n = found_played[agent], check_played[agent]
        f_k, c_k = found_counts[key], check_counts[key]
        if f_n < MIN_FOUND_AGENT_ROUNDS or c_n < MIN_CHECK_AGENT_ROUNDS:
            continue
        f_rate, c_rate = f_k / f_n, c_k / c_n
        if f_rate < MIN_RATE or c_rate < MIN_RATE:
            continue
        other_k, other_n = _other_counts(others, key)
        if other_n <= MIN_OTHER_AGENT_ROUNDS:
            continue
        own_rate = (f_k + c_k) / (f_n + c_n)
        other_rate = other_k / other_n
        gap = own_rate - other_rate
        if gap < MIN_GAP:
            continue
        eligible.append({
            "agent": agent, "ability": ability, "spot": spot,
            "found": [f_k, f_n], "check": [c_k, c_n], "other": [other_k, other_n],
            "rate": own_rate, "other_rate": other_rate, "gap": gap,
        })

    eligible.sort(key=lambda x: (-x["gap"], x["agent"], x["ability"], x["spot"]))
    unique = []
    seen = set()
    for item in eligible:
        key = (item["agent"], item["ability"], _plain_spot(item["spot"]))
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
        if len(unique) == LIMIT:
            break
    return unique


def frequent_setups(rounds: list[dict], others: dict) -> list[dict]:
    """The three setups a team repeats most, with no test: only counts to look at."""
    counts, played = _counts(rounds)
    order = sorted(counts, key=lambda k: (-counts[k], k))
    picked, seen = [], set()
    for key in order:
        agent, ability, spot = key
        plain = (agent, ability, _plain_spot(spot))
        if plain in seen:
            continue
        seen.add(plain)
        picked.append({"agent": agent, "ability": ability, "spot": spot,
                       "count": [counts[key], played[agent]],
                       "other": list(_other_counts(others, key))})
        if len(picked) == LIMIT:
            break
    return picked


def setups_test(rounds_by_team: dict[str, list[dict]]) -> dict:
    """Backtest setup recurrence on each team's last quarter of whole matches."""
    # A check is one selected setup in one hidden round where its agent was played, so a
    # round counts once per selected setup. "rounds" counts each such round once, and
    # "all_checks" also counts hidden rounds where the agent was not played.
    totals = dict.fromkeys(SETUPS_TEST_KEYS, 0)
    for team, rounds in rounds_by_team.items():
        order = _series_order(rounds)
        if len(order) < 4:
            continue
        found_end = max(1, int(len(order) * 0.5))
        check_end = max(found_end + 1, int(len(order) * 0.75))
        found_series = set(order[:found_end])
        analysis_series = set(order[:check_end])
        analysis = [r for r in rounds if r["series"] in analysis_series]
        held = [r for r in rounds if r["series"] not in analysis_series]
        opponents = [r for other, rs in rounds_by_team.items() if other != team for r in rs]
        other_counts, other_played = _counts(opponents)
        candidate_keys = {key for r in analysis for key in _setups(r)}
        others = {key: (other_counts[key], other_played[key[0]]) for key in candidate_keys}
        selected = find_setups(analysis, others, found_series=found_series)
        totals["setups"] += len(selected)
        held_played = Counter()
        held_repeated = Counter()
        for r in held:
            held_played.update(_agents(r))
            held_repeated.update(_setups(r))
        for setup in selected:
            key = (setup["agent"], setup["ability"], setup["spot"])
            played = held_played[setup["agent"]]
            repeated = held_repeated[key]
            totals["checks"] += played
            totals["all_checks"] += len(held)
            totals["repeated"] += repeated
            totals["expected"] += setup["other_rate"] * played
            totals["gone"] += played == 0
        agents = {setup["agent"] for setup in selected}
        totals["rounds"] += sum(bool(agents & _agents(r)) for r in held)
        # Fair comparison: the same pages and as many setups, picked by plain counting.
        # Then the top counted setup where the rule found something, and where it did not.
        frequent = frequent_setups(analysis, others)
        for n, setup in enumerate(frequent):
            key = (setup["agent"], setup["ability"], setup["spot"])
            checks, repeated = held_played[setup["agent"]], held_repeated[key]
            if n < len(selected):
                totals["frequent_checks"] += checks
                totals["frequent_repeated"] += repeated
            if n == 0:
                page = "passed" if selected else "failed"
                totals[f"{page}_top_checks"] += checks
                totals[f"{page}_top_repeated"] += repeated
    return totals