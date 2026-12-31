"""Build the site's data files: aggregates, tells, model weights and the backtest.

    python -m firsttell.build                 # real data -> web/data (git-ignored)
    python -m firsttell.build --sample        # invented data -> web/sample (committed)
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import numpy as np

from .geometry import SITE_WORDS, THREE_SITES, MapFrame, kmeans, name_zones, nearest
from .model import SiteModel, team_prior
from .setups import PLACED, SETUPS_TEST_KEYS, find_setups, frequent_setups, setups_test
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


def build_map(name: str, rounds: list[dict], team_names: dict,
              all_rounds: list[dict] | None = None) -> dict:
    rounds.sort(key=lambda r: r["start"])
    all_rounds = rounds if all_rounds is None else all_rounds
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
        appearances = [r for r in all_rounds if tid in (r["attack"]["id"], r["defend"]["id"])]
        latest = max(appearances, key=lambda r: (r["date"], r.get("start", 0), str(r["series"])))
        last_match = [r for r in appearances if r["series"] == latest["series"]]
        last_agents = sorted({c["agent"] for r in last_match for c in r["casts"]
                              if c["agent"] and c["side"] == (
                                  "attacker" if r["attack"]["id"] == tid else "defender")})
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
            "last_match": {"agents": last_agents}, "last_match_date": latest["date"],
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


def build_setups_map(name: str, all_rounds: list[dict], planted_rounds: list[dict],
                     map_data: dict, team_names: dict) -> tuple[dict, dict]:
    """Build aggregate defensive setup and gadget heat data from every map round."""
    k = len(map_data["sites"])
    plant_points = np.array([r["plant"]["at"] for r in planted_rounds], float)

    def spawn(side):
        return np.median([c["at"] for r in planted_rounds for c in r["casts"]
                          if c["side"] == side and c["t"] < 0 and c["at"]], axis=0)

    centres = kmeans(plant_points, k)
    frame = MapFrame(spawn("attacker"), spawn("defender"), cloud_of(planted_rounds))
    centres = centres[frame.to_view(centres)[:, 0].argsort()]
    site_view = frame.to_view(centres)
    placed = [(r, c) for r in all_rounds for c in r["casts"]
              if c["side"] == "defender" and c["t"] <= 0 and c["ability"] in PLACED and c["at"]]
    if placed:
        spot_centres = kmeans(frame.to_view([c["at"] for _, c in placed]), 16)
        spot_names = name_zones(
            spot_centres, site_view, frame.to_view(spawn("attacker"))[0])
    else:
        spot_centres = np.empty((0, 2))
        spot_names = []

    by_team: dict[str, list[dict]] = defaultdict(list)
    for r in all_rounds:
        tid = r["defend"]["id"]
        agents = {c["agent"] for c in r["casts"]
                  if c["side"] == "defender" and c["agent"]}
        setups, site_hits, cells = set(), set(), set()
        for c in r["casts"]:
            if not (c["side"] == "defender" and c["t"] <= 0
                    and c["ability"] in PLACED and c["at"] and c["agent"]):
                continue
            view = frame.to_view(c["at"])[0]
            spot = int(nearest(view, spot_centres)[0])
            site_hits.add(int(nearest(c["at"], centres)[0]))
            setups.add((c["agent"], c["ability"], spot_names[spot]))
            cell = np.clip((view * 24).astype(int), 0, 23)
            cells.add((c["agent"], c["ability"], int(cell[0]), int(cell[1])))
        by_team[tid].append({**r, "agents": agents, "setups": setups,
                             "_site_hits": site_hits, "_cells": cells})

    team_labels = {t["id"]: t["name"] for t in map_data["teams"]}
    teams = []
    for tid, team_label in team_labels.items():
        defense_rounds = by_team.get(tid, [])
        ordered = sorted(defense_rounds, key=lambda r: (r["date"], r.get("start", 0), str(r["series"])))
        series_order = list(dict.fromkeys(r["series"] for r in ordered))
        defense_series = set(series_order)
        all_others = [r for other_id, rs in by_team.items() if other_id != tid for r in rs]
        other_setup_counts, other_agent_counts = Counter(), Counter()
        for r in all_others:
            other_setup_counts.update(r["setups"])
            other_agent_counts.update(r["agents"])
        candidates = {key for r in defense_rounds for key in r["setups"]}
        others = {key: (other_setup_counts[key], other_agent_counts[key[0]]) for key in candidates}
        found = find_setups(defense_rounds, others)

        appearances = [r for r in all_rounds
                       if tid in (r["attack"]["id"], r["defend"]["id"])]
        if not appearances:
            continue
        last_round = max(appearances, key=lambda r: (
            r["date"], r.get("start", 0), str(r["series"])))
        last_series = last_round["series"]
        last_rows = [r for r in all_rounds
                     if r["series"] == last_series
                     and tid in (r["attack"]["id"], r["defend"]["id"])]
        last_agents = {"attack": set(), "defense": set()}
        for r in last_rows:
            side = "attack" if r["attack"]["id"] == tid else "defense"
            cast_side = "attacker" if side == "attack" else "defender"
            last_agents[side].update(c["agent"] for c in r["casts"]
                                     if c["side"] == cast_side and c["agent"])

        last_five = set(series_order[-5:])
        heat_all, heat_last = Counter(), Counter()
        heat_any_all, heat_any_last = Counter(), Counter()
        heat_agent_all, heat_agent_last = Counter(), Counter()
        heat_ability_all, heat_ability_last = Counter(), Counter()
        played_all, played_last = Counter(), Counter()
        cover = np.zeros(k, int)
        for r in defense_rounds:
            played_all.update(r["agents"])
            if r["series"] in last_five:
                played_last.update(r["agents"])
            for site in r["_site_hits"]:
                cover[site] += 1
            heat_all.update(r["_cells"])
            any_cells = {(x, y) for _, _, x, y in r["_cells"]}
            agent_cells = {(agent, x, y) for agent, _, x, y in r["_cells"]}
            ability_cells = {(ability, x, y) for _, ability, x, y in r["_cells"]}
            heat_any_all.update(any_cells)
            heat_agent_all.update(agent_cells)
            heat_ability_all.update(ability_cells)
            if r["series"] in last_five:
                heat_last.update(r["_cells"])
                heat_any_last.update(any_cells)
                heat_agent_last.update(agent_cells)
                heat_ability_last.update(ability_cells)
        heat_agents = sorted(played_all)
        heat_abilities = sorted({key[1] for key in heat_all})
        agent_index = {agent: i for i, agent in enumerate(heat_agents)}
        ability_index = {ability: i for i, ability in enumerate(heat_abilities)}
        heat_rows = [[agent_index[a], ability_index[b], x, y, count, heat_last[(a, b, x, y)]]
                     for (a, b, x, y), count in sorted(heat_all.items())]
        any_rows = [[x, y, count, heat_any_last[(x, y)]]
                    for (x, y), count in sorted(heat_any_all.items())]
        agent_rows = [[[x, y, count, heat_agent_last[(a, x, y)]]
                       for (agent, x, y), count in sorted(heat_agent_all.items()) if agent == a]
                      for a in heat_agents]
        ability_rows = [[[x, y, count, heat_ability_last[(b, x, y)]]
                         for (ability, x, y), count in sorted(heat_ability_all.items()) if ability == b]
                        for b in heat_abilities]
        heat = {
            "grid": 24, "agents": heat_agents, "abilities": heat_abilities,
            "rows": heat_rows, "all_rows": any_rows,
            "agent_rows": agent_rows, "ability_rows": ability_rows,
            "played": [[agent_index[a], played_all[a], played_last[a]] for a in heat_agents],
        }
        teams.append({
            "id": tid, "name": team_label or plain(team_names.get(tid, tid)),
            "defense_rounds": len(defense_rounds), "defense_matches": len(defense_series),
            "from": min((r["date"] for r in defense_rounds), default=min(r["date"] for r in appearances)),
            "to": max((r["date"] for r in defense_rounds), default=max(r["date"] for r in appearances)),
            "last_match_date": last_round["date"],
            "last_match": {side: sorted(agents) for side, agents in last_agents.items()},
            "cover": {site: round(int(cover[i]) / max(1, len(defense_rounds)), 3)
                      for i, site in enumerate(map_data["sites"])},
            "setups": found,
            "frequent": [] if found else frequent_setups(defense_rounds, others),
            "heat": heat,
        })
    teams.sort(key=lambda t: (t["name"].casefold(), t["id"]))
    data = {
        "map": name,
        "spots": [{"name": label, "at": np.round(point, 4).tolist()}
                  for label, point in zip(spot_names, spot_centres)],
        "teams": teams,
    }
    return data, dict(by_team)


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
    all_by_map = defaultdict(list)
    for r in rounds:
        if r["map"]:
            all_by_map[r["map"]].append(r)
        if usable(r):
            by_map[r["map"]].append(r)
    out.mkdir(parents=True, exist_ok=True)
    maps = []
    setup_rounds_by_map = []
    final = {"habits": 0, "calls": 0, "rounds": 0, "right": 0, "expected": 0.0, "guess": 0}
    for name in sorted(by_map):
        if len(by_map[name]) < MIN_MAP_ROUNDS:
            continue
        m = build_map(name, by_map[name], names, all_by_map[name])
        maps.append(m)
        setup_map, defense_by_team = build_setups_map(
            name, all_by_map[name], by_map[name], m, names)
        setup_rounds_by_map.append(defense_by_team)
        # How many setups could come up: the agent was played on defense last time.
        ready = {t["id"]: sum(s["agent"] in t["last_match"]["defense"] for s in t["setups"])
                 for t in setup_map["teams"]}
        for team in m["teams"]:
            team["setups"] = ready.get(team["id"], 0)
        teams_by_id = defaultdict(list)
        for r in by_map[name]:
            teams_by_id[r["attack"]["id"]].append(r)
        tested = final_test(teams_by_id, len(m["sites"]), [z["name"] for z in m["zones"]])
        for key in ("habits", "calls", "rounds", "right", "expected", "guess"):
            final[key] += tested[key]
        (out / f"{name}.json").write_text(json.dumps(m, separators=(",", ":")))
        (out / f"setups-{name}.json").write_text(
            json.dumps(setup_map, separators=(",", ":")))
        b = m["backtest"]
        print(f"{name:9} rounds {m['rounds']:5}  later rounds {b['test']:4}  habit "
              f"{b['habit']['right'] / b['test']:.0%}  tells {b['tells']['right'] / b['test']:.0%}"
              f"  team pages {len(m['teams'])}", flush=True)
    proof = total(maps)
    proof["matches"] = len({r["series"] for r in rounds})
    proof["final_test"] = {**final, "expected": round(final["expected"], 1)}
    setup_test = dict.fromkeys(SETUPS_TEST_KEYS, 0)
    for defense_by_team in setup_rounds_by_map:
        tested = setups_test(defense_by_team)
        for key in setup_test:
            setup_test[key] += tested[key]
    setup_test["expected"] = round(setup_test["expected"], 1)
    proof["setups_test"] = setup_test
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
