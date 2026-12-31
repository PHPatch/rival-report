import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

from firsttell.build import build, display_teams, plain, usable
from firsttell.geometry import MapFrame, kmeans, name_zones
from firsttell.ingest import RoundReader
from firsttell.model import SiteModel, team_prior
from firsttell.sample import make_rounds
from firsttell.tells import chance_of, features, final_test, find_tells, sheet_tells, split_series

ROOT = Path(__file__).resolve().parents[1]


def test_display_teams_clean_names_disambiguate_collisions_and_sort():
    teams = [
        {"id": "gold-1", "name": "Shopify Rebellion Gold (1)", "to": "2026-03-18", "matches": 10},
        {"id": "gold-2", "name": "Shopify Rebellion Gold (2)", "to": "2026-02-20", "matches": 8},
        {"id": "gold-3", "name": "Shopify Rebellion Gold (3)", "to": "2026-03-29", "matches": 7},
        {"id": "single", "name": "Team Alpha (1)", "to": "2026-01-15", "matches": 4},
        {"id": "lower", "name": "alpha team", "to": "2026-01-16", "matches": 4},
        {"id": "symbol", "name": "#Wildcard (2)", "to": "2026-01-17", "matches": 4},
        {"id": "same-count-a", "name": "Mirror (1)", "to": "2026-04-02", "matches": 3},
        {"id": "same-count-b", "name": "Mirror (2)", "to": "2026-04-29", "matches": 3},
    ]

    result = display_teams(teams)
    by_id = {team["id"]: team["name"] for team in result}

    assert by_id["gold-1"] == "Shopify Rebellion Gold (Mar 2026, 10 matches)"
    assert by_id["gold-2"] == "Shopify Rebellion Gold (Feb 2026)"
    assert by_id["gold-3"] == "Shopify Rebellion Gold (Mar 2026, 7 matches)"
    assert by_id["single"] == "Team Alpha"
    assert by_id["same-count-a"] != by_id["same-count-b"]
    assert {team["id"] for team in result} == {team["id"] for team in teams}
    assert [team["id"] for team in result].index("lower") < [team["id"] for team in result].index("single")
    assert result[-1]["id"] == "symbol"


# --- reading the feed ---------------------------------------------------------
def env(sec, kind, **kw):
    a, act, t = kind.split("-", 2)
    e = {"type": kind, "actor": {"type": a, "id": "a", "state": {}},
         "action": act, "target": {"type": t, "id": "t", "state": {}}, "seriesState": {}}
    for k, v in kw.items():
        e[k] = {**e[k], **v} if isinstance(e.get(k), dict) else v
    return {"occurredAt": f"2026-01-01T00:{sec // 60:02d}:{sec % 60:02d}.000Z", "events": [e]}


def one_round(game="g1", at=0):
    state = {"games": [{"id": game, "map": {"name": "haven"}, "titleVersion": {"name": "1"}, "teams": [
        {"id": "T1", "name": "One", "side": "attacker", "players": [{"id": "p1", "character": {"id": "omen"}}]},
        {"id": "T2", "name": "Two", "side": "defender", "players": []}]}]}
    p = {"name": "x", "side": "attacker", "game": {"position": {"x": 10.4, "y": 20.6}}}
    return [
        env(at, "game-started-round", actor={"id": game}, target={"state": {"sequenceNumber": 3}}, seriesState=state),
        env(at + 5, "player-used-ability", actor={"id": "p1", "state": p}, target={"id": "dark-cover"}),
        env(at + 30, "round-ended-freezetime"),
        env(at + 42, "player-used-ability", actor={"id": "p1", "state": p}, target={"id": "dark-cover"}),
        env(at + 70, "player-completed-plantBomb", actor={"id": "p1", "state": p}),
        env(at + 90, "team-won-round", actor={"id": "T1"}),
        env(at + 95, "game-ended-round"),
    ]


def test_reader_times_start_when_barriers_drop():
    r = RoundReader({"series": "s"})
    for e in one_round():
        r.feed(e)
    (got,) = r.result()
    assert [c["t"] for c in got["casts"]] == [-1.0, 12.0]  # buy phase is negative
    assert got["casts"][1] | {"at": [10, 21], "agent": "omen"} == got["casts"][1]
    assert got["plant"]["t"] == 40.0 and got["won_by"] == "T1" and got["attack"]["name"] == "One"


def test_abandoned_map_is_dropped():
    r = RoundReader()
    for e in one_round("dead"):
        r.feed(e)
    r.feed(env(200, "series-!started-game", target={"id": "dead"}))
    for e in one_round("real", 300):
        r.feed(e)
    assert [x["game"] for x in r.result()] == ["real"]


def test_plants_inside_the_window_are_not_used():
    r = make_rounds(matches=1)[0]
    assert usable(r)
    r["plant"]["t"] = 19.0
    assert not usable(r)
    r["plant"] = None
    assert not usable(r)


# --- geometry -----------------------------------------------------------------
def test_left_and_right_are_the_attackers_view():
    # Engine axes: x forward, y right. Attackers walk forward, so bigger y is right.
    pts = [[0, 0], [10000, -4000], [10000, 4000]]
    f = MapFrame([0, 0], [10000, 0], pts)
    start, left, right = f.to_view(pts)
    assert left[0] < start[0] < right[0]
    assert left[1] < start[1]  # further forward is higher on the page


def test_kmeans_finds_sites_and_is_repeatable():
    rng = np.random.default_rng(1)
    x = np.vstack([rng.normal(c, 200, (n, 2)) for c, n in (((0, 0), 300), ((9000, 0), 60), ((0, 9000), 200))])
    a, b = kmeans(x, 3), kmeans(x, 3)
    assert np.allclose(a, b)
    for c in ((0, 0), (9000, 0), (0, 9000)):
        assert np.linalg.norm(a - c, axis=1).min() < 100


def test_zone_names_are_unique():
    z = np.random.default_rng(0).random((14, 2))
    names = name_zones(z, np.array([[0.2, 0.1], [0.8, 0.1]]), np.array([0.5, 0.95]))
    assert len(set(names)) == 14


# --- tells --------------------------------------------------------------------
def test_features_respect_window_side_and_first_time():
    r = {"casts": [{"side": "attacker", "t": t, "at": [0, 0], "ability": a} for a, t in
                   (("x", 9), ("x", 4), ("late", 21), ("buy", -1))]
         + [{"side": "defender", "t": 3, "at": [0, 0], "ability": "d"}],
         "kills": [{"side": "defender", "t": 8, "at": [5, 5], "to": [0, 0]}]}
    r["casts"].sort(key=lambda c: c["t"])
    assert features(r, 20, lambda p: 0) == {("x", 0): 4, ("fight", 0): 8}


def test_chance_of_matches_hand_values():
    assert chance_of(2, 2, 0.5) == pytest.approx(0.25)
    assert chance_of(0, 5, 0.3) == pytest.approx(1)


def team_rounds(found, later):
    """(hits, misses) with the feature, plus balanced rounds without it."""
    out = []
    for part, (hit, miss) in enumerate((found, later)):
        rows = [({("smoke", 1): 3.0}, 0)] * hit + [({("smoke", 1): 3.0}, 1)] * miss
        rows += [({}, 1)] * (hit + 2) + [({}, 0)] * (miss + 2)
        for i, (seen, site) in enumerate(rows):
            series = part * 3 + i % 3 if part == 0 else 3 + i % 2
            out.append({"series": str(series), "start": series * 1000 + i, "seen": seen, "site": site})
    return out


@pytest.mark.parametrize("later,status", [((5, 1), "held"), ((1, 5), "faded"), ((1, 1), "new")])
def test_status_comes_from_later_matches_only(later, status):
    (t,) = find_tells(team_rounds((9, 1), later), {}, 2)
    assert t["found"] == [9, 10] and t["check"] == [later[0], sum(later)]
    assert t["status"] == status


def test_kind_ignores_later_rounds():
    league = {("smoke", 1): np.array([60, 40])}
    kinds = {find_tells(team_rounds((9, 1), l), league, 2)[0]["kind"] for l in ((6, 0), (0, 6))}
    assert kinds == {"team"}


def test_coin_flips_are_not_tells():
    assert find_tells(team_rounds((6, 5), (3, 3)), {}, 2) == []


def test_matches_are_never_split():
    rounds = make_rounds(matches=10)
    early = split_series(rounds)
    first_late = min(r["start"] for r in rounds if r["series"] not in early)
    assert len(early) == 6 and all(r["start"] < first_late for r in rounds if r["series"] in early)


def final_test_rounds(held_hits=9):
    rows = []
    for match in range(12):
        if match < 6:
            feature_sites = [0] * 9 + [1]
        elif match < 9:
            feature_sites = [0] * 8 + [1] * 2
        else:
            feature_sites = [0] * held_hits + [1] * (10 - held_hits)
        sites = [(site, {("smoke", 1): 3.0}) for site in feature_sites]
        sites += [(site, {}) for site in [0] * 15 + [1] * 15]
        for i, (site, seen) in enumerate(sites):
            rows.append({"series": f"match-{match:02}", "date": f"2030-01-{match + 1:02}",
                         "start": (12 - match) * 100000 + i, "site": site, "seen": seen})
    return {"team": rows}


def test_final_test_finds_a_fading_habit_but_scores_it_badly():
    result = final_test(final_test_rounds(held_hits=1), 2)
    assert result["habits"] == 1
    assert result["rounds"] == 30
    assert result["right"] < result["expected"]


def test_final_test_scores_a_persistent_habit_well():
    result = final_test(final_test_rounds(held_hits=9), 2)
    assert result["habits"] == 1
    assert result["rounds"] == 30
    assert result["right"] > result["expected"]


def test_final_test_never_uses_held_back_rounds_to_choose_habits(monkeypatch):
    import firsttell.tells as tells

    chosen = []
    select = tells.sheet_tells

    def record_selection(candidates, *_):
        result = select(candidates, *_)
        chosen.append([t["feature"] for t in result])
        return result

    monkeypatch.setattr(tells, "sheet_tells", record_selection)
    rounds = final_test_rounds(held_hits=9)
    final_test(rounds, 2)
    for rows in rounds.values():
        for r in rows:
            if r["series"] >= "match-09":
                r["site"] = 1 - r["site"]
                r["seen"] = {}
    final_test(rounds, 2)
    assert chosen == [[("smoke", 1)], [("smoke", 1)]]


def test_final_test_partitions_whole_matches_by_date(monkeypatch):
    import firsttell.tells as tells

    rounds = {"team": [
        {"series": f"match-{i:02}", "date": f"2030-02-{i + 1:02}", "start": 0,
         "site": i % 2, "seen": {}}
        for i in range(12) for _ in range(i + 1)
    ]}
    calls = []
    original = tells.find_tells

    def record_call(rows, league, n_sites, **kwargs):
        calls.append((rows, kwargs.get("found_series")))
        return original(rows, league, n_sites, **kwargs)

    monkeypatch.setattr(tells, "find_tells", record_call)
    final_test(rounds, 2)
    training_and_confirmation, found = calls[0]
    assert {r["series"] for r in training_and_confirmation} == {f"match-{i:02}" for i in range(9)}
    assert {s: sum(r["series"] == s for r in training_and_confirmation)
            for s in {r["series"] for r in training_and_confirmation}} == {
                f"match-{i:02}": i + 1 for i in range(9)}
    assert found == {f"match-{i:02}" for i in range(6)}


def test_python_and_javascript_share_sheet_selection(built, tmp_path):
    from firsttell.tells import sheet_tells

    tells = [
        {"feature": ("small", 0), "status": "held", "check": [4, 4], "base_check": 0.5},
        {"feature": ("large", 0), "status": "held", "check": [8, 10], "base_check": 0.5},
        {"feature": ("exact-five", 0), "status": "held", "check": [4, 5], "base_check": 0.5},
        {"feature": ("exact-lift", 0), "status": "held", "check": [65, 100], "base_check": 0.5},
        {"feature": ("below-lift", 0), "status": "held", "check": [6490, 10000], "base_check": 0.5},
        {"feature": ("below-half", 0), "status": "held", "check": [49, 100], "base_check": 0.2},
        {"feature": ("not-held", 0), "status": "faded", "check": [10, 10], "base_check": 0.5},
    ]
    expected = [t["feature"][0] for t in sheet_tells(tells)]
    assert expected == ["large", "exact-five", "exact-lift"]
    sheet_fixture = tmp_path / "sheet.json"
    sheet_fixture.write_text(json.dumps({
        "tells": [{**t, "ability": t["feature"][0], "zone": t["feature"][1]}
                  for t in tells],
        "expected": expected,
    }))
    map_fixture = tmp_path / "map.json"
    map_fixture.write_text(json.dumps(built[1]))
    subprocess.run(["node", str(ROOT / "tests" / "core.test.mjs"), str(map_fixture), str(sheet_fixture)],
                   check=True)


# --- model --------------------------------------------------------------------
def test_model_learns_signal_and_ignores_rare_features():
    rng = np.random.default_rng(0)
    y = rng.integers(0, 2, 600)
    seen = [{("a", int(s if rng.random() < 0.9 else 1 - s))} for s in y]
    seen[0] |= {("rare", 0)}
    prior = np.full((600, 2), 0.5)
    m = SiteModel(2).fit(seen, prior, y)
    assert ("rare", 0) not in m.vocab
    p = m.predict([{("a", 0)}, set()], prior[:2])
    assert 0.8 < p[0, 0] < 0.95 and 0.4 < p[1, 0] < 0.6


def test_team_prior_leans_on_league_when_thin():
    assert team_prior([1, 0], [500, 500])[0] < 0.6
    assert team_prior([90, 10], [500, 500])[0] > 0.8


# --- whole build --------------------------------------------------------------
@pytest.fixture(scope="module")
def built(tmp_path_factory):
    out = tmp_path_factory.mktemp("web")
    return build(make_rounds(), out, True), json.loads((out / "samplemap.json").read_text())


def test_planted_habit_is_found_and_marked_as_the_teams_own(built):
    team = next(t for t in built[1]["teams"] if t["name"] == "Sample Team A")
    own = [t for t in team["tells"] if t["kind"] == "team"]
    # With this many habits tried, luck puts a stranger on the list now and then;
    # the planted one must dominate it and survive the later matches.
    planted = [t for t in own if t["ability"] == "dark-cover"]
    assert len(planted) > len(own) / 2 and any(t["status"] == "held" for t in planted)


def test_backtest_beats_habit_on_sample(built):
    p = built[0]["proof"]
    assert p["tells"]["right"] > p["habit"]["right"] and p["tells"]["log_loss"] < p["habit"]["log_loss"]


def test_build_reports_final_test_proof(built):
    final = built[0]["proof"]["final_test"]
    assert set(final) == {"guess", "habits", "calls", "rounds", "right", "expected"}
    assert final["habits"] >= 0 and final["right"] <= final["calls"] and final["rounds"] <= final["calls"]


def test_shuffled_sites_give_no_edge(tmp_path):
    """The guard against leaks: with random labels the read must be a coin flip."""
    rounds = make_rounds(seed=3)
    rng = np.random.default_rng(5)
    order = rng.permutation(len(rounds))
    plants = [rounds[i]["plant"] for i in order]
    for r, p in zip(rounds, plants):
        r["plant"] = p
        r["kills"] = []
    t = build(rounds, tmp_path, True)["proof"]["tells"]
    assert 0.42 < t["right"] / t["n"] < 0.58


def test_page_logic_matches_python(built, tmp_path):
    f = tmp_path / "m.json"
    f.write_text(json.dumps(built[1]))
    subprocess.run(["node", str(ROOT / "tests" / "core.test.mjs"), str(f)], check=True)


def test_no_match_data_in_git():
    files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT,
                           capture_output=True, text=True, check=True).stdout.split()
    bad = (".zst", ".jsonl", ".parquet", ".sqlite", ".duckdb", ".csv")
    assert files and not [x for x in files if x.endswith(bad) or x.startswith(("web/data", "cache"))]
    # A real file copied over the sample must fail too, so look inside
    assert sorted(x for x in files if x.startswith("web/") and x.endswith(".json")) == [
        "web/sample/index.json", "web/sample/samplemap.json",
        "web/sample/setups-samplemap.json"]
    index = json.loads((ROOT / "web/sample/index.json").read_text())
    sample = json.loads((ROOT / "web/sample/samplemap.json").read_text())
    setups = json.loads((ROOT / "web/sample/setups-samplemap.json").read_text())
    assert index["sample"] and sample["map"] == "samplemap"
    assert setups["map"] == "samplemap"


def test_only_small_excerpts_of_rounds(built):
    """The data licence allows small excerpts only: a few rounds per held habit, no more."""
    tells = [t for team in built[1]["teams"] for t in team["tells"]]
    assert tells
    for t in tells:
        assert len(t["evidence"]) <= (3 if t["status"] == "held" else 0)
        assert len(t["dots"]) <= len(t["evidence"])


def test_two_spots_with_the_same_name_count_once_in_the_final_test():
    tells = [{"feature": ("smoke", z), "site": 0, "status": "held", "check": [9 - z, 10], "base_check": 0.4}
             for z in (0, 1, 2)]
    names = ["left lane", "left lane (2)", "middle"]
    assert [t["feature"][1] for t in sheet_tells(tells, names)] == [0, 2]


def test_drill_names_have_no_feed_suffix():
    assert plain("Team (2)") == "Team"
    assert plain("Team (GC)") == "Team (GC)"
