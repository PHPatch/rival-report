"""Find early habits that give away the site, and check them on later matches."""

from __future__ import annotations

import re
from collections import defaultdict
from math import comb

import numpy as np

FOUND_SHARE = 0.6     # earliest 60% of a team's matches: where tells are found
MIN_FOUND = 6         # rounds a habit must appear in before we look at it
MIN_CHECK = 3         # later rounds needed before we call it checked
MIN_RATE = 0.65
MIN_LIFT = 0.12
SHEET_MIN_RIGHT = 0.5
SHEET_MIN_LIFT = 0.15
SHEET_MIN_ROUNDS = 5
SHEET_LIMIT = 3


def features(round_: dict, window: float, zone_of) -> dict[tuple[str, int], float]:
    """What a defender could have noticed in the first ``window`` seconds.

    Returns {(ability or 'fight', zone): first time seen}.
    """
    seen: dict[tuple[str, int], float] = {}
    for c in round_["casts"]:
        if c["side"] == "attacker" and 0 <= c["t"] <= window and c["at"]:
            seen.setdefault((c["ability"], zone_of(c["at"])), c["t"])
    for k in round_["kills"]:
        spot = k["at"] if k["side"] == "attacker" else k["to"]
        if 0 <= k["t"] <= window and spot:
            seen.setdefault(("fight", zone_of(spot)), k["t"])
    return seen


def chance_of(k: int, n: int, p: float) -> float:
    """P(at least k hits in n rounds) if the true rate were p."""
    p = min(max(p, 1e-9), 1 - 1e-9)
    return sum(comb(n, i) * p**i * (1 - p) ** (n - i) for i in range(k, n + 1))


def shrink(k: float, n: float, prior: float, weight: float = 4.0) -> float:
    return (k + weight * prior) / (n + weight)


def split_series(rounds: list[dict], share: float = FOUND_SHARE) -> set[str]:
    """Series ids in the early part. Whole matches only, never split mid-match."""
    order = list(dict.fromkeys(r["series"] for r in sorted(rounds, key=lambda r: r["start"])))
    return set(order[: max(1, round(len(order) * share))])


def find_tells(rounds: list[dict], league: dict, n_sites: int,
               found_series: set[str] | None = None) -> list[dict]:
    """``rounds`` are one team's planted attack rounds on one map, each with
    ``seen`` (features) and ``site``. ``league`` maps feature -> site counts of
    every other team on this map. Optionally supply the exact whole-series
    discovery set instead of using the default chronological split."""
    if not rounds:
        return []
    early = split_series(rounds) if found_series is None else found_series
    base = [np.bincount([r["site"] for r in rounds if (r["series"] in early) == want],
                        minlength=n_sites) for want in (True, False)]
    by_feature = defaultdict(list)
    for r in rounds:
        for f in r["seen"]:
            by_feature[f].append(r)
    out = []
    for f, rs in by_feature.items():
        found = [r for r in rs if r["series"] in early]
        if len(found) < MIN_FOUND:
            continue
        hits = np.bincount([r["site"] for r in found], minlength=n_sites)
        s = int(hits.argmax())
        n1, k1 = len(found), int(hits[s])
        base1 = base[0][s] / base[0].sum()
        if k1 / n1 < MIN_RATE or shrink(k1, n1, base1) - base1 < MIN_LIFT:
            continue
        if chance_of(k1, n1, base1) > 0.10:
            continue
        later = [r for r in rs if r["series"] not in early]
        n2, k2 = len(later), sum(r["site"] == s for r in later)
        base2 = float(base[1][s] / base[1].sum()) if base[1].sum() else base1
        lg = league.get(f, np.zeros(n_sites))
        league_n, league_k = int(lg.sum()), int(lg[s])
        league_rate = league_k / league_n if league_n else None
        # Judged on the early rounds only, so the later check stays a fair test
        own = league_n >= 20 and k1 / n1 - league_rate >= 0.10 \
            and chance_of(k1, n1, league_rate) < 0.10
        out.append({
            "feature": f, "site": s, "found": [k1, n1], "check": [k2, n2],
            "base": round(float(base1), 3), "base_check": round(base2, 3),
            "usual": [int(base[1][s]), int(base[1].sum())],
            "league": [league_k, league_n],
            "status": "new" if n2 < MIN_CHECK else "held" if k2 / n2 > base2 else "faded",
            "kind": "team" if own else "map",
            "rounds": rs,
        })
    rank = {"held": 0, "new": 1, "faded": 2}
    out.sort(key=lambda t: (rank[t["status"]], t["kind"] != "team",
                            -shrink(t["found"][0] + t["check"][0],
                                    t["found"][1] + t["check"][1], t["base"], 8)))
    return out


def sheet_tells(tells: list[dict], zone_names: list[str] | None = None) -> list[dict]:
    """Apply the Habit sheet's qualification, sample-size priority and limit.

    With zone names, two spots that read the same count once, as on the page."""
    eligible = []
    for tell in tells:
        right, rounds = tell["check"]
        base = tell.get("base_check", 0)
        if (tell["status"] == "held" and rounds > 0
                and right / rounds >= SHEET_MIN_RIGHT
                and right / rounds - base >= SHEET_MIN_LIFT):
            eligible.append(tell)

    def score(tell):
        right, rounds = tell["check"]
        base = tell.get("base_check", 0)
        return (right + 4 * base) / (rounds + 4) - base

    eligible.sort(key=lambda t: (t["check"][1] < SHEET_MIN_ROUNDS,
                                 -score(t), -t["check"][1]))
    if zone_names:
        unique = {}
        for tell in eligible:
            ability, zone = tell["feature"]
            spot = re.sub(r" \(\d+\)$", "", zone_names[int(zone)])
            unique.setdefault((ability, tell["site"], spot), tell)
        eligible = list(unique.values())
    return eligible[:SHEET_LIMIT]


def final_test(rounds_by_team: dict[str, list[dict]], n_sites: int,
               zone_names: list[str] | None = None) -> dict:
    """Evaluate sheet habits on each team's last quarter of whole matches."""
    # A round that shows two habits is two calls on one round, so both are counted
    totals = {"habits": 0, "calls": 0, "rounds": 0, "right": 0, "expected": 0.0, "guess": 0}
    for rounds in rounds_by_team.values():
        by_series: dict[str, list[dict]] = defaultdict(list)
        for r in rounds:
            by_series[r["series"]].append(r)
        order = sorted(by_series, key=lambda series: (
            min(r["date"] for r in by_series[series]),
            min(r.get("start", 0) for r in by_series[series]), str(series)))
        n_matches = len(order)
        found_end = max(1, int(n_matches * 0.5))
        confirm_end = max(found_end + 1, int(n_matches * 0.75))
        if confirm_end >= n_matches:
            continue

        found_series = set(order[:found_end])
        analysis = [r for series in order[:confirm_end] for r in by_series[series]]
        held = [r for series in order[confirm_end:] for r in by_series[series]]
        tells = find_tells(analysis, {}, n_sites, found_series=found_series)
        selected = sheet_tells(tells, zone_names)
        totals["habits"] += len(selected)
        features = {tell["feature"] for tell in selected}
        totals["rounds"] += sum(not features.isdisjoint(r["seen"]) for r in held)
        common = int(np.bincount([r["site"] for r in analysis], minlength=n_sites).argmax())
        for tell in selected:
            seen = [r for r in held if tell["feature"] in r["seen"]]
            right = sum(r["site"] == tell["site"] for r in seen)
            rate = (sum(r["site"] == tell["site"] for r in held) / len(held)) if held else 0
            totals["calls"] += len(seen)
            totals["right"] += right
            totals["guess"] += sum(r["site"] == common for r in seen)
            totals["expected"] += len(seen) * rate

    return totals
