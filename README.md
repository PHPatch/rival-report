# Rival Report

Rival Report helps VALORANT coaches spot early utility habits that give away an attacking team's target site, then see whether those habits hold up in later matches.

**[Try the demo](https://first-tell.amplify.app)** or [watch the video](https://youtu.be/KYugbY1SlQA). An entry in the Cloud9 x JetBrains hackathon, category 1.

- **Habit sheet:** a one-page printout with up to three habits and a “What if?” comparison: lean on the read or play your normal defense. It uses past-round counts, not a forecast. Pick Cloud9 to see the same evidence from their side.
- **Report:** pick a team and map. See every habit, how it did later, and the latest rounds to watch.
- **Live read:** tap what you have seen this round and watch the odds move.
- **Drill:** watch the first 20 seconds of real rounds and call the site against the tool.
- **Proof:** how often Rival Report chose the right site in matches it did not use to build its read.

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
7. The Habit sheet is stricter. A habit needs to be right in at least half of its later rounds and beat the usual rate there by 15 points. Small samples are pulled toward the usual rate before ranking.

Grouping of spots uses positions from all matches, but never the result of a round.

Site letters are in `firsttell/site_letters.json`, left to right as attackers see the map. Each was matched by comparing where the spike was planted with the site coordinates listed by [valorant-api.com](https://valorant-api.com). A map with no entry shows left and right.

## Built with JetBrains Junie

Junie CLI wrote the Habit sheet in eight prompts, one commit each. The prompts, what it caught and what it missed are in [AI_SHOWCASE.md](AI_SHOWCASE.md). The rest of the project was written with Claude.

## Data

Match data is licensed for this hackathon only. It is never committed: `cache/` and `web/data/` are git-ignored, and a test checks this. The demo shows a few example rounds per habit and five drill rounds per map, about 1.3% of the rounds read. Match data provided by GRID, © GRID eSports GmbH and Riot Games, Inc. Ability positions © 2026 Cloud9 Esports, Inc. This project is not endorsed by Riot Games, Cloud9, JetBrains or GRID.

The code is under the MIT licence.
