"""Find early habits that give away the site, and check them on later matches."""

from __future__ import annotations

from collections import defaultdict
from math import comb

import numpy as np

FOUND_SHARE = 0.6     # earliest 60% of a team's matches: where tells are found
MIN_FOUND = 6         # rounds a habit must appear in before we look at it
MIN_CHECK = 3         # later rounds needed before we call it checked
MIN_RATE = 0.65
MIN_LIFT = 0.12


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


def find_tells(rounds: list[dict], league: dict, n_sites: int) -> list[dict]:
    """``rounds`` are one team's planted attack rounds on one map, each with
    ``seen`` (features) and ``site``. ``league`` maps feature -> site counts of
    every other team on this map."""
    if not rounds:
        return []
    early = split_series(rounds)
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
