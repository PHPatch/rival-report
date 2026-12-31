from copy import deepcopy
import json

from firsttell.build import build
from firsttell.sample import make_rounds
from firsttell.setups import find_setups, frequent_setups, setups_test


def rows_for(team, matches=10, rounds_per_match=10, setup_matches=None):
    setup_matches = set(range(matches) if setup_matches is None else setup_matches)
    rounds = []
    for match in range(matches):
        for n in range(rounds_per_match):
            rounds.append({
                "series": f"{team}-{match}", "date": f"2030-01-{match + 1:02d}",
                "start": match * 100 + n, "agents": {"cypher"},
                "setups": {("cypher", "trapwire", "left lane")}
                if match in setup_matches and n < 6 else set(),
            })
    return rounds


def test_find_setups_uses_whole_matches_and_agent_round_denominator():
    rounds = rows_for("own")
    others = {("cypher", "trapwire", "left lane"): (10, 100)}

    found, = find_setups(rounds, others)

    assert found["agent"] == "cypher"
    assert found["ability"] == "trapwire"
    assert found["spot"] == "left lane"
    assert found["found"] == [36, 60]
    assert found["check"] == [24, 40]
    assert found["other"] == [10, 100]
    assert found["gap"] == 0.5


def test_find_setups_skips_thin_opponent_agent_sample():
    rounds = rows_for("own")
    assert not find_setups(rounds, {("cypher", "trapwire", "left lane"): (0, 20)})


def test_find_setups_deduplicates_names_and_keeps_three():
    keys = [
        ("cypher", "trapwire", "left lane (1)"),
        ("cypher", "trapwire", "left lane (2)"),
        ("cypher", "spycam", "right lane"),
        ("cypher", "turret", "mid"),
    ]
    rounds = []
    for match in range(10):
        for n in range(10):
            rounds.append({
                "series": f"own-{match}", "date": f"2030-01-{match + 1:02d}",
                "start": match * 100 + n, "agents": {"cypher"},
                "setups": (set(keys[:2]) if n < 9 else set())
                | (set(keys[2:]) if n < 8 else set()),
            })
    others = {key: (0, 100) for key in keys}

    selected = find_setups(rounds, others)

    assert len(selected) == 3
    assert sum(setup["spot"].startswith("left lane") for setup in selected) == 1
    assert [setup["gap"] for setup in selected] == sorted(
        (setup["gap"] for setup in selected), reverse=True)


def test_setups_test_does_not_select_from_last_quarter():
    rounds = rows_for("own", matches=8, rounds_per_match=10)
    others = rows_for("other", matches=8, rounds_per_match=10, setup_matches={0})
    by_team = {"own": rounds, "other": others}
    hidden_changed = deepcopy(by_team)
    for round_ in hidden_changed["own"]:
        if round_["series"] in {"own-6", "own-7"}:
            round_["setups"].clear()

    original = setups_test(by_team)
    changed = setups_test(hidden_changed)

    assert original["setups"] == changed["setups"] == 1
    assert original["rounds"] == 20
    assert original["repeated"] == 12
    assert original["expected"] == 1.5
    assert original["gone"] == 0
    assert changed["repeated"] == 0


def test_build_writes_setup_spots_heat_and_proof(tmp_path):
    rounds = make_rounds()
    index = build(rounds, tmp_path, True)
    setup_map = json.loads((tmp_path / "setups-samplemap.json").read_text())
    main_map = json.loads((tmp_path / "samplemap.json").read_text())

    assert len(setup_map["spots"]) == 16
    assert all(t["defense_rounds"] >= 20 for t in setup_map["teams"])
    assert {t["id"] for t in setup_map["teams"]} == {t["id"] for t in main_map["teams"]}
    assert {t["id"]: t["name"] for t in setup_map["teams"]} == {
        t["id"]: t["name"] for t in main_map["teams"]}
    assert all(t["last_match_date"] for t in main_map["teams"])
    assert all(t["last_match"]["agents"] for t in main_map["teams"])
    for team in setup_map["teams"]:
        heat = team["heat"]
        assert heat["grid"] == 24
        assert all(len(row) == 6 and 0 <= row[2] < 24 and 0 <= row[3] < 24
                   for row in heat["rows"])
        assert all(len(row) == 4 and 0 <= row[0] < 24 and 0 <= row[1] < 24
                   for row in heat["all_rows"])
        assert len(heat["agent_rows"]) == len(heat["agents"])
        assert len(heat["ability_rows"]) == len(heat["abilities"])
        assert team["last_match"].keys() == {"attack", "defense"}
        assert team["last_match_date"]
        assert set(team["cover"]) == set(main_map["sites"])
    assert set(index["proof"]["setups_test"]) == {
        "setups", "checks", "rounds", "all_checks", "repeated", "expected", "gone",
        "frequent_checks", "frequent_repeated", "passed_top_checks",
        "passed_top_repeated", "failed_top_checks", "failed_top_repeated"}


def test_setup_map_counts_defense_rounds_without_plants(tmp_path):
    rounds = make_rounds(matches=24)
    for round_ in rounds[::24]:
        round_["plant"] = None
    build(rounds, tmp_path, True)
    setup_map = json.loads((tmp_path / "setups-samplemap.json").read_text())
    expected = {}
    for round_ in rounds:
        tid = round_["defend"]["id"]
        expected[tid] = expected.get(tid, 0) + 1
    assert {team["id"]: team["defense_rounds"] for team in setup_map["teams"]} == expected

def test_a_round_with_two_selected_setups_is_two_checks_but_one_round():
    rounds = rows_for("own", matches=8)
    for r in rounds:
        if r["setups"]:
            r["setups"] = {("cypher", "trapwire", "left lane"), ("cypher", "spycam", "mid")}
    others = rows_for("other", matches=8, setup_matches=set())
    result = setups_test({"own": rounds, "other": others})
    assert result["setups"] == 2
    assert result["rounds"] == 20
    assert result["checks"] == 40
    assert result["repeated"] == 24


def test_hidden_rounds_without_the_agent_only_count_in_all_checks():
    rounds = rows_for("own", matches=8)
    for r in rounds:
        if r["series"] == "own-7":
            r["agents"], r["setups"] = {"omen"}, set()
    others = rows_for("other", matches=8, setup_matches=set())
    result = setups_test({"own": rounds, "other": others})
    assert (result["checks"], result["rounds"], result["all_checks"]) == (10, 10, 20)


def test_frequent_setups_are_plain_counts():
    top, = frequent_setups(rows_for("own"), {("cypher", "trapwire", "left lane"): (3, 50)})
    assert top["count"] == [60, 100]
    assert top["other"] == [3, 50]


def test_plain_counting_gets_as_many_picks_as_the_rule():
    rounds = rows_for("own", matches=8)
    for r in rounds:
        if int(r["start"]) % 10 < 3:  # a weaker second setup that the rule rejects
            r["setups"] = r["setups"] | {("cypher", "spycam", "mid")}
    others = rows_for("other", matches=8, setup_matches=set())
    result = setups_test({"own": rounds, "other": others})
    assert result["setups"] == 1
    assert result["frequent_checks"] == result["checks"] == 20
    assert result["passed_top_checks"] == 20


def test_a_page_where_nothing_passes_counts_as_failed():
    rounds = rows_for("own", matches=8, setup_matches={0})
    others = rows_for("other", matches=8, setup_matches=set())
    result = setups_test({"own": rounds, "other": others})
    assert result["setups"] == result["frequent_checks"] == 0
    assert (result["failed_top_checks"], result["failed_top_repeated"]) == (20, 0)
