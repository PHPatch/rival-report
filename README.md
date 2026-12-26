# First Tell

First Tell shows VALORANT coaches which early utility gives away the site an attacking team is about to hit, and whether that habit held up in later matches.

- **Report:** pick a team and map. See each habit, the rounds behind it, and how it did later. Pick Cloud9 to see what they give away themselves.
- **Live read:** tap what you have seen this round and watch the odds move.
- **Drill:** watch the first 20 seconds of real rounds and call the site against the tool.
- **Proof:** how often the read was right on matches it never learned from.

## Run it

Python 3.13 or newer. Node 22 is needed only for the tests.

```bash
pip install -r requirements.txt
python -m firsttell.build --sample      # invented data, no download needed
python -m http.server 8000 -d web       # open http://localhost:8000
python -m pytest
```

For the real matches, clone the [hackathon data](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter) next to this folder and accept its licence. Then:

```bash
python -m firsttell.ingest              # about 20 minutes, one core
python -m firsttell.build               # about 20 seconds
```

The page uses the real data when it is there and falls back to the labelled sample.

## Method

1. Each match feed becomes one record per round: who cast what, from where, when, and where the spike was planted. Abandoned and invalid maps are dropped.
2. Sites and spots are found by grouping plant and cast positions. The map sketch is drawn only from where players have been, so there is no map art.
3. Only the first 20 seconds count, and only rounds planted after that. Otherwise the tool would be reading the plant itself.
4. A habit must show up in at least 6 rounds of a team's earlier matches and beat that team's usual split. It is then checked on the team's later matches, and the page says if it faded.
5. The live read is a small softmax regression per map. Each sighting adds a visible number of points.
6. The backtest learns from the earlier 70% of rounds and is scored on the rest. One test shuffles the sites and requires the edge to vanish.

Grouping of spots uses positions from all matches, but never the result of a round.

To show site letters instead of left and right, fill in `firsttell/site_letters.json`, for example `{"haven": ["A", "B", "C"]}`, left to right as attackers see the map.

## Data

Match data is licensed for this hackathon only. It is never committed: `cache/` and `web/data/` are git-ignored, and a test checks this. Match data provided by GRID, © GRID eSports GmbH and Riot Games, Inc. Ability positions © 2026 Cloud9 Esports, Inc. This project is not endorsed by Riot Games, Cloud9, JetBrains or GRID.

The code is under the MIT licence.
