"""Stream GRID VALORANT feeds into one small record per round.

The feeds are licensed, so everything written here goes to the git-ignored
``cache/`` folder. Usage:

    python -m firsttell.ingest --data ../stl-hackathon-2026-grid-starter
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
from datetime import datetime
from pathlib import Path

import orjson
import zstandard

# Heavy snapshots that we never need. Skipping the JSON parse halves the run time.
SKIP = (b'"type":"game-set-gameClock"', b'"type":"player-damaged-player"')


def seconds(stamp: str) -> float:
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()


def read_lines(path: Path):
    with open(path, "rb") as raw:
        stream = zstandard.ZstdDecompressor().stream_reader(raw)
        yield from io.BufferedReader(stream, 1 << 20)


def read_envelopes(path: Path):
    for line in read_lines(path):
        if not any(s in line[:3000] for s in SKIP):
            yield orjson.loads(line)


def _game(state: dict, game_id: str | None = None) -> dict:
    games = state.get("games") or [{}]
    if game_id:
        for g in games:
            if g.get("id") == game_id:
                return g
    return games[-1]


def _pos(state: dict):
    p = (state.get("game") or {}).get("position")
    return [round(p["x"]), round(p["y"])] if p else None


class RoundReader:
    """Turns a GRID event stream into round records. No file access: easy to test."""

    def __init__(self, meta: dict | None = None):
        self.meta = meta or {}
        self.rounds: list[dict] = []
        self.dropped: set[str] = set()
        self.agents: dict[tuple[str, str], str] = {}
        self.cur: dict | None = None

    def feed(self, envelope: dict) -> None:
        t = seconds(envelope["occurredAt"])
        for e in envelope["events"]:
            self._event(e, t)

    def _event(self, e: dict, t: float) -> None:
        kind = e["type"]
        ss = e.get("seriesState") or {}
        if kind == "grid-started-feed":
            self.cur = None
        elif kind == "series-!started-game":  # abandoned map: its rounds never count
            self.dropped.add(e["target"]["id"])
            self.cur = None
        elif kind == "game-started-round":
            self._start(e, ss, t)
        elif self.cur is None:
            return
        elif kind == "round-ended-freezetime":
            self.cur["live"] = t
        elif kind == "player-used-ability":
            self._cast(e, t)
        elif kind == "player-killed-player":
            a, v = e["actor"]["state"], e["target"]["state"]
            self.cur["kills"].append({"t": self._clock(t), "k": e["actor"]["id"],
                                      "side": a.get("side"), "at": _pos(a), "to": _pos(v)})
        elif kind == "player-completed-plantBomb":
            self.cur["plant"] = {"t": self._clock(t), "at": _pos(e["actor"]["state"])}
        elif kind == "team-won-round":
            self.cur["won_by"] = e["actor"]["id"]
        elif kind == "game-ended-round":
            self._end()

    def _start(self, e: dict, ss: dict, t: float) -> None:
        g = _game(ss, e["actor"]["id"])
        sides = {}
        for team in g.get("teams", []):
            sides[team.get("side")] = {"id": team["id"], "name": team["name"],
                                       "loadout": team.get("loadoutValue", 0)}
            for p in team.get("players", []):
                if p.get("character"):
                    self.agents[g["id"], p["id"]] = p["character"]["id"]
        self.cur = {
            "game": e["actor"]["id"], "map": (g.get("map") or {}).get("name"),
            "patch": (g.get("titleVersion") or {}).get("name"),
            "n": e["target"]["state"]["sequenceNumber"], "start": t, "live": None,
            "attack": sides.get("attacker"), "defend": sides.get("defender"),
            "casts": [], "kills": [], "plant": None, "won_by": None, **self.meta,
        }

    def _clock(self, t: float) -> float:
        """Seconds since the barriers dropped; negative means buy phase."""
        base = self.cur["live"]
        return round(t - base, 1) if base else -1.0

    def _cast(self, e: dict, t: float) -> None:
        s = e["actor"]["state"]
        self.cur["casts"].append({
            "t": self._clock(t), "p": e["actor"]["id"], "name": s.get("name"),
            "side": s.get("side"), "agent": self.agents.get((self.cur["game"], e["actor"]["id"])),
            "ability": e["target"]["id"], "at": _pos(s)})

    def _end(self) -> None:
        r = self.cur
        if r["live"] and r["attack"] and r["defend"] and r["won_by"]:
            self.rounds.append(r)
        self.cur = None

    def result(self) -> list[dict]:
        return [r for r in self.rounds if r["game"] not in self.dropped]


def valid_games(data: Path) -> set[str]:
    with open(data / "meta" / "games.csv", encoding="utf-8", newline="") as f:
        return {g["game_id"] for g in csv.DictReader(f)
                if g["title"] == "val" and g["session_valid"] == "True"}


def read_series(data: Path, row: dict, ok: set[str]) -> list[dict]:
    reader = RoundReader({"series": row["series_id"], "event": row["event"],
                          "date": row["scheduled_start"][:10]})
    for envelope in read_envelopes(data / row["file"]):
        reader.feed(envelope)
    return [r for r in reader.result() if r["game"] in ok]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, default=Path(
        os.environ.get("STL_DATA_DIR", "../stl-hackathon-2026-grid-starter")))
    ap.add_argument("--out", type=Path, default=Path("cache/rounds.jsonl"))
    ap.add_argument("--events", default="", help="only events whose name contains this")
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    ok = valid_games(a.data)
    with open(a.data / "val" / "series.csv", encoding="utf-8", newline="") as f:
        rows = [r for r in csv.DictReader(f) if a.events in r["event"]]
    rows.sort(key=lambda r: r["scheduled_start"])
    rows = rows[:a.limit] if a.limit else rows
    a.out.parent.mkdir(parents=True, exist_ok=True)
    total = 0
    with open(a.out, "w", encoding="utf-8") as out:
        for i, row in enumerate(rows, 1):
            for r in read_series(a.data, row, ok):
                out.write(json.dumps(r, separators=(",", ":")) + "\n")
                total += 1
            if i % 25 == 0 or i == len(rows):
                print(f"{i}/{len(rows)} series, {total} rounds", flush=True)


if __name__ == "__main__":
    main()
