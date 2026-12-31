"""Build the site's data files: aggregates, tells, model weights and the backtest.

    python -m firsttell.build                 # real data -> web/data (git-ignored)
    python -m firsttell.build --sample        # invented data -> web/sample (committed)
"""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from datetime import date
from pathlib import Path

import numpy as np

from .geometry import SITE_WORDS, THREE_SITES, MapFrame, kmeans, name_zones, nearest
from .model import SiteModel, team_prior
from .tells import features, final_test, find_tells

WINDOW = 20.0          # seconds after the barriers drop
N_ZONES = 14
MIN_MAP_ROUNDS = 400
MIN_TEAM_ROUNDS = 20
HOME_TEAMS = ("Cloud9", "Cloud9 GC")
MIN_HOME_ROUNDS = 12
# The data licence allows only small excerpts of rounds in the demo, so few are shown.
DRILL_PER_MAP = 5
ROUNDS_PER_HABIT = 3
GRID = 96


LETTERS = Path(__file__).with_name("site_letters.json")


def site_names(map_name: str, k: int) -> list[str]:
    """The site letters, left to right in the attackers' view (site_letters.json), or
    plain left/right for a map that has none there."""
    letters = json.loads(LETTERS.read_text()).get(map_name) or []
    return [f"{x} site" for x in letters] if len(letters) == k else SITE_WORDS[k]


def plain(name: str) -> str:
    """A team name without the feed's trailing "(2)"."""
    return re.sub(r" \(\d+\)$", "", name)


def display_teams(teams: list[dict]) -> list[dict]:
    cleaned = [plain(team["name"]) for team in teams]
    by_name: dict[str, list[int]] = defaultdict(list)
    for i, name in enumerate(cleaned):
        by_name[name.casefold()].append(i)

    dates = [date.fromisoformat(team["to"][:10]) for team in teams]
    names = []
    for i, name in enumerate(cleaned):
        group = by_name[name.casefold()]
        if len(group) > 1:
            last_seen = dates[i]
            when = f"{last_seen.strftime('%b')} {last_seen.year}"
            if sum((dates[j].year, dates[j].month) == (last_seen.year, last_seen.month)
                   for j in group) > 1:
                matches = teams[i]["matches"]
                when += f", {matches} {'match' if matches == 1 else 'matches'}"
            name += f" ({when})"
        names.append(name)

    duplicate_labels: dict[str, list[int]] = defaultdict(list)
    for i, name in enumerate(names):
        duplicate_labels[name.casefold()].append(i)
    for group in duplicate_labels.values():
        if len(group) > 1:
            for i in group:
                names[i] += f", team ID {teams[i]['id']}"

    result = [{**team, "name": name} for team, name in zip(teams, names)]
    return sorted(result, key=lambda team: (
        not team["name"].lstrip()[:1].isalnum(), team["name"].casefold()))


def usable(r: dict) -> bool:
    """Reads only count when the plant came after the window closed."""
    return bool(r["plant"] and r["plant"]["at"] and r["plant"]["t"] > WINDOW and r["map"])


def cloud_of(rounds: list[dict]) -> np.ndarray:
    pts = [c["at"] for r in rounds for c in r["casts"] if c["at"]]
    pts += [p for r in rounds for k in r["kills"] for p in (k["at"], k["to"]) if p]
    return np.array(pts, float)


def sketch(view: np.ndarray) -> list[list[int]]:
    """A map outline drawn only from where players have been: [col, row, level 1..4]."""
    view = view[((view >= 0) & (view < 1)).all(1)]  # feeds hold a few stray positions
    cells = (view * GRID).astype(int)
    n = np.zeros((GRID, GRID), int)
    np.add.at(n, (cells[:, 1], cells[:, 0]), 1)
    ys, xs = np.nonzero(n >= max(2, len(view) // 40000))
    cut = np.quantile(n[ys, xs], [0.35, 0.65, 0.88])
    return [[int(x), int(y), int(np.searchsorted(cut, n[y, x]) + 1)] for y, x in zip(ys, xs)]


def score(prob: np.ndarray, y: np.ndarray) -> dict:
    top = prob.argmax(1)
    p = prob[np.arange(len(y)), y]
    return {"right": int((top == y).sum()), "n": len(y),
            "log_loss_sum": float(-np.log(p).sum())}


def build_map(name: str, rounds: list[dict], team_names: dict) -> dict:
    rounds.sort(key=lambda r: r["start"])
    k = 3 if name in THREE_SITES else 2
    plants = np.array([r["plant"]["at"] for r in rounds], float)
    centres = kmeans(plants, k)

    def spawn(side):
        return np.median([c["at"] for r in rounds for c in r["casts"]
                          if c["side"] == side and c["t"] < 0 and c["at"]], axis=0)

    frame = MapFrame(spawn("attacker"), spawn("defender"), cloud_of(rounds))
    centres = centres[frame.to_view(centres)[:, 0].argsort()]
    early_casts = [c["at"] for r in rounds for c in r["casts"]
                   if c["side"] == "attacker" and 0 <= c["t"] <= WINDOW and c["at"]]
    zones = kmeans(early_casts, N_ZONES)
    site_view, zone_view = frame.to_view(centres), frame.to_view(zones)
    zone_names = name_zones(zone_view, site_view, frame.to_view(spawn("attacker"))[0])
    agents: dict[str, set] = defaultdict(set)
    for r in rounds:
        r["site"] = int(nearest(r["plant"]["at"], centres)[0])
        r["seen"] = features(r, WINDOW, lambda p: int(nearest(p, zones)[0]))
        for c in r["casts"]:
            if c["agent"]:
                agents[c["ability"]].add(c["agent"])

    # --- time-ordered backtest: train on the first 70% of dates, test on the rest
    cut = rounds[int(len(rounds) * 0.7)]["date"]
    train = [r for r in rounds if r["date"] < cut]
    test = [r for r in rounds if r["date"] >= cut]
    league = np.bincount([r["site"] for r in train], minlength=k)
    own = defaultdict(lambda: np.zeros(k))
    for r in train:
        own[r["attack"]["id"]][r["site"]] += 1

    def prior(rs, leave_one_out=False):
        rows = []
        for r in rs:
            c = own[r["attack"]["id"]].copy()
            if leave_one_out:
                c[r["site"]] -= 1
            rows.append(team_prior(c, league))
        return np.array(rows)

    y_train = np.array([r["site"] for r in train])
    y_test = np.array([r["site"] for r in test])
    model = SiteModel(k).fit([r["seen"] for r in train], prior(train, True), y_train)
    p_prior = prior(test)
    p_model = model.predict([r["seen"] for r in test], p_prior)
    conf = p_model.max(1)
    hit = p_model.argmax(1) == y_test
    bins = [[lo, int(m.sum()), int(hit[m].sum()), float(conf[m].sum())]
            for lo in (0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)
            for m in [(conf >= lo) & (conf < lo + 0.1 + (lo == 0.9))]]

    # --- team pages
    by_team = defaultdict(list)
    for r in rounds:
        by_team[r["attack"]["id"]].append(r)
    all_counts: dict = defaultdict(lambda: np.zeros(k, int))
    for r in rounds:
        for f in r["seen"]:
            all_counts[f][r["site"]] += 1
    teams = []
    for tid, rs in by_team.items():
        nm = team_names[tid]
        if len(rs) < (MIN_HOME_ROUNDS if nm in HOME_TEAMS else MIN_TEAM_ROUNDS):
            continue
        mine: dict = defaultdict(lambda: np.zeros(k, int))
        for r in rs:
            for f in r["seen"]:
                mine[f][r["site"]] += 1
        others = {f: all_counts[f] - mine[f] for f in mine}
        tells = find_tells(rs, others, k)
        counts = np.bincount([r["site"] for r in rs], minlength=k)
        teams.append({
            "id": tid, "name": nm, "rounds": len(rs), "split": counts.tolist(),
            "matches": len({r["series"] for r in rs}),
            "from": rs[0]["date"], "to": rs[-1]["date"],
            "prior": [round(float(v), 4) for v in team_prior(counts, league)],
            "tells": [pack_tell(t, frame) for t in tells],
        })
    teams = display_teams(teams)
    # Evenly spaced later rounds with something to look at: not picked by outcome
    ready = [i for i, r in enumerate(test) if len(r["seen"]) >= 3]
    picks = ready[:: max(1, len(ready) // DRILL_PER_MAP)][:DRILL_PER_MAP]
    return {
        "map": name, "sites": site_names(name, k), "site_at": np.round(site_view, 4).tolist(),
        "zones": [{"name": n, "at": np.round(v, 4).tolist()} for n, v in zip(zone_names, zone_view)],
        "start_at": np.round(frame.to_view(spawn("attacker"))[0], 4).tolist(),
        "sketch": sketch(frame.to_view(cloud_of(rounds), clip=False)), "grid": GRID,
        "abilities": {a: sorted(g) for a, g in agents.items()},
        "rounds": len(rounds), "matches": len({r["series"] for r in rounds}),
        "model": model.export(), "teams": teams,
        "backtest": {
            "cut": cut, "train": len(train), "test": len(test),
            "habit": score(p_prior, y_test), "tells": score(p_model, y_test), "bins": bins,
        },
        "drill": [pack_drill(test[i], p_model[i], p_prior[i], frame) for i in picks],
    }


def pack_tell(t: dict, frame: MapFrame) -> dict:
    ability, zone = t["feature"]
    rows, dots = [], []
    for r in t["rounds"][-ROUNDS_PER_HABIT:] if t["status"] == "held" else []:
        when = r["seen"][t["feature"]]
        rows.append([r["date"], plain(r["defend"]["name"]), r["n"], round(when), r["site"]])
        if ability != "fight":
            c = next(c for c in r["casts"] if c["ability"] == ability and c["t"] == when)
            dots.append(np.round(frame.to_view(c["at"])[0], 3).tolist() + [r["site"]])
    return {**{x: t[x] for x in ("site", "found", "check", "base", "base_check", "usual",
                                 "league", "status", "kind")},
            "ability": ability, "zone": zone, "evidence": rows[::-1], "dots": dots}


def pack_drill(r: dict, p: np.ndarray, prior: np.ndarray, frame: MapFrame) -> dict:
    marks = [{"t": c["t"], "what": c["ability"], "who": c["agent"],
              "at": np.round(frame.to_view(c["at"])[0], 3).tolist()}
             for c in r["casts"] if c["side"] == "attacker" and 0 <= c["t"] <= WINDOW and c["at"]]
    return {"team": plain(r["attack"]["name"]), "vs": plain(r["defend"]["name"]), "date": r["date"],
            "n": r["n"], "site": r["site"], "marks": marks,
            "seen": [f"{a}@{z}" for a, z in sorted(r["seen"])],
            "prior": [float(v) for v in prior], "read": [round(float(v), 4) for v in p]}


def total(maps: list[dict]) -> dict:
    out: dict = {}
    for side in ("habit", "tells"):
        s = [m["backtest"][side] for m in maps]
        n = sum(x["n"] for x in s)
        out[side] = {"right": sum(x["right"] for x in s), "n": n,
                     "log_loss": round(sum(x["log_loss_sum"] for x in s) / n, 3)}
    out["bins"] = [[row[0][0], sum(b[1] for b in row), sum(b[2] for b in row),
                    round(sum(b[3] for b in row), 1)]
                   for row in zip(*(m["backtest"]["bins"] for m in maps))]
    pooled = {}
    for kind in ("team", "map"):
        ts = [t for m in maps for tm in m["teams"] for t in tm["tells"]
              if t["kind"] == kind and t["check"][1]]
        n = sum(t["check"][1] for t in ts)
        pooled[kind] = {
            "tells": len(ts), "found_right": sum(t["found"][0] for t in ts),
            "found_n": sum(t["found"][1] for t in ts),
            "later_right": sum(t["check"][0] for t in ts), "later_n": n,
            "expected": round(sum(t["base_check"] * t["check"][1] for t in ts), 1),
            "testable": sum(t["status"] != "new" for t in ts),
            "held": sum(t["status"] == "held" for t in ts)}
    out["tells_later"] = pooled
    return out


def build(rounds: list[dict], out: Path, sample: bool) -> dict:
    names: dict[str, str] = {}
    for r in sorted(rounds, key=lambda r: r["start"]):
        for side in ("attack", "defend"):
            names[r[side]["id"]] = r[side]["name"]
    by_map = defaultdict(list)
    for r in rounds:
        if usable(r):
            by_map[r["map"]].append(r)
    out.mkdir(parents=True, exist_ok=True)
    maps = []
    final = {"habits": 0, "calls": 0, "rounds": 0, "right": 0, "expected": 0.0, "guess": 0}
    for name in sorted(by_map):
        if len(by_map[name]) < MIN_MAP_ROUNDS:
            continue
        m = build_map(name, by_map[name], names)
        maps.append(m)
        teams_by_id = defaultdict(list)
        for r in by_map[name]:
            teams_by_id[r["attack"]["id"]].append(r)
        tested = final_test(teams_by_id, len(m["sites"]), [z["name"] for z in m["zones"]])
        for key in ("habits", "calls", "rounds", "right", "expected", "guess"):
            final[key] += tested[key]
        (out / f"{name}.json").write_text(json.dumps(m, separators=(",", ":")))
        b = m["backtest"]
        print(f"{name:9} rounds {m['rounds']:5}  later rounds {b['test']:4}  habit "
              f"{b['habit']['right'] / b['test']:.0%}  tells {b['tells']['right'] / b['test']:.0%}"
              f"  team pages {len(m['teams'])}", flush=True)
    proof = total(maps)
    proof["matches"] = len({r["series"] for r in rounds})
    proof["final_test"] = {**final, "expected": round(final["expected"], 1)}
    index = {
        "sample": sample, "window": WINDOW, "total_rounds": len(rounds),
        "planted": sum(bool(r["plant"]) for r in rounds),
        "used": sum(m["rounds"] for m in maps),
        "matches": len({r["series"] for r in rounds}),
        "from": min(r["date"] for r in rounds), "to": max(r["date"] for r in rounds),
        "maps": [{"id": m["map"], "teams": [[t["id"], t["name"], t["rounds"], len(t["tells"])]
                                            for t in m["teams"]]} for m in maps],
        "proof": proof,
    }
    (out / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    return index


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rounds", type=Path, default=Path("cache/rounds.jsonl"))
    ap.add_argument("--sample", action="store_true")
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    if a.sample:
        from .sample import make_rounds
        rounds = make_rounds()
    else:
        with open(a.rounds, encoding="utf-8") as f:
            rounds = [json.loads(line) for line in f]
    index = build(rounds, a.out or Path("web/sample" if a.sample else "web/data"), a.sample)
    print(json.dumps(index["proof"], indent=1))


if __name__ == "__main__":
    main()
