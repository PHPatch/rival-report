"""Invented rounds in the same shape as ``ingest`` writes, including repeatable
and abandoned defensive gadget placements."""

from __future__ import annotations

import numpy as np

SPOTS = {0: [(-4000, 2500), (-4300, 5200)], 1: [(4000, 2500), (4300, 5200)]}
SITES = {0: (-4000, 8000), 1: (4000, 8000)}
KIT = [("dark-cover", "omen"), ("recon-bolt", "sova"), ("fault-line", "breach"),
       ("cyber-cage", "cypher")]


def make_rounds(seed: int = 7, teams: int = 6, matches: int = 48, per_match: int = 24) -> list[dict]:
    """In-game axes here: x is right, y is forward, then turned to the engine's axes."""
    rng = np.random.default_rng(seed)
    names = [f"Sample Team {chr(65 + i)}" for i in range(teams)]

    def at(x, y, spread=350):
        px, py = rng.normal((x, y), spread)
        return [round(py), round(px)]  # engine: x forward, y right

    defensive_matches = {team: [] for team in range(teams)}
    for m in range(matches):
        a = m % teams
        b = (m + 1 + m // teams % (teams - 1)) % teams
        for team in (a, b):
            defensive_matches[team].append(m)
    stopped_matches = (set(defensive_matches[1][int(len(defensive_matches[1]) * 0.75):])
                       if teams > 1 else set())
    rounds = []
    for m in range(matches):
        a, b = m % teams, (m + 1 + m // teams % (teams - 1)) % teams
        for n in range(1, per_match + 1):
            atk, dfn = (a, b) if n <= per_match // 2 else (b, a)
            site = int(rng.random() < 0.5)
            fallback_x = rng.normal(0, 3000)
            if dfn == 0:
                gadget_at = at(-3500, 9000, 120)
            elif dfn == 1 and m not in stopped_matches:
                gadget_at = at(3500, 9000, 120)
            elif dfn == 1:
                gadget_at = at(0, 9000, 400)
            else:
                gadget_at = at(fallback_x, 9000)
            casts = [{"t": -1.0, "p": "d", "name": "d", "side": "defender", "agent": "cypher",
                      "ability": "trapwire", "at": gadget_at},
                     {"t": -1.0, "p": "s", "name": "s", "side": "attacker", "agent": "sova",
                      "ability": "recon-bolt", "at": at(0, -500)}]
            for ability, agent in KIT:
                if rng.random() < 0.6:
                    side = site if rng.random() < 0.6 else 1 - site
                    if atk == 0 and ability == "dark-cover":  # Team A's planted habit
                        side = site if rng.random() < 0.95 else 1 - site
                    spot = SPOTS[side][int(rng.integers(2))]
                    casts.append({"t": round(float(rng.uniform(2, 19)), 1), "p": agent,
                                  "name": agent, "side": "attacker", "agent": agent,
                                  "ability": ability, "at": at(*spot)})
            kills = [{"t": round(float(rng.uniform(8, 60)), 1), "k": "x", "side": "attacker",
                      "at": at(*SPOTS[site][1], 900), "to": at(*SITES[site], 900)} for _ in range(4)]
            rounds.append({
                "game": f"g{m}", "map": "samplemap", "patch": "0.0", "n": n,
                "start": m * 100000.0 + n * 100, "live": m * 100000.0 + n * 100 + 30,
                "attack": {"id": str(atk), "name": names[atk], "loadout": 0},
                "defend": {"id": str(dfn), "name": names[dfn], "loadout": 0},
                "casts": casts, "kills": kills,
                "plant": {"t": 45.0, "at": at(*SITES[site])}, "won_by": str(atk),
                "series": f"sample-{m}", "event": "Sample League",
                "date": f"2030-{1 + m // 28:02d}-{1 + m % 28:02d}"})
    return rounds
