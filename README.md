# Rival Report

Rival Report helps VALORANT coaches prepare for the next opponent. It finds early utility habits that give away the site a team is about to attack, then shows which habits held up in later matches.

**[Try the demo](https://rival-report.amplify.app)** or [watch the video](https://youtu.be/OtCJTaM_GqA). An entry in the Cloud9 x JetBrains hackathon, category 1. It was first submitted as First Tell.

![Habit sheet for one team on Haven](docs/habit-sheet.png)

- **Habit sheet:** one printable page with up to three habits. For each: what you'll see, where to lean, what happens if you hold your normal defense, and how often the read was wrong. Pick Cloud9 and it shows what the team itself gives away.
- **Setups:** a heatmap of the tripwires, turrets and other gadgets a team places before the round starts, with filters for agent, gadget and recent matches. It names the setups that came back in later matches.
- **Agent check:** habits and setups say whether the team played that agent in its last match on the map.
- **Report:** every habit for a team and map, whether it held up or faded, and the latest rounds to watch.
- **Live read:** tap what a team has shown and watch the odds move. It is for match prep and review, not for use during a match.
- **Drill:** watch the first 20 seconds of a real round and call the site against the tool.
- **Proof:** the results below, with the gaps.

**One finding about Cloud9:** on Haven, their Game Changers team set the same Cypher cage, left lane near the site, in 20 of the 38 rounds they played Cypher (53%). Other teams do that in 14%. It came back in 10 of the 21 newest rounds. The data is 4 matches, July to September 2026.

## Does it work?

| Test | Size | Rival Report | Compare with |
|---|---|---|---|
| Habit sheet, on matches hidden from it | 182 calls | 65% | 46%: how often teams went to those sites anyway |
| Live read, on later matches | 8,320 rounds | 62% | 48%: guessing each team's usual site |
| Setups, on matches hidden from them | 1,978 checks in 1,604 rounds | came back in 45% | 24%: how often other teams use the same spot |

A setups check is one setup in one hidden round where the team played that agent. Counting every hidden round, setups came back in 894 of 2,794 (32%), because teams change agents.

Plain counting picks setups about as well as our rule: the same number of most frequent setups per page came back in 895 of 2,055 checks (44%). What the rule adds is when to trust them. Where a team passed it, their most frequent setup came back in 747 of 1,630 checks (46%). Where nothing passed, 939 of 3,154 (30%).

For the first and last tests, each team's newest quarter of matches was held back. The sheet's rule picked 58 habits from the older matches, and only then were the hidden ones counted. Those habits made 182 calls on 169 different rounds. They come from 21 teams. That is a small sample, so read 65% as roughly 58 to 72%.

## What coaches say they need

We haven't had a coach test Rival Report yet, so we read what coaches say in public interviews, and Cloud9's own brief.

Two sources changed the app:

- mCe, then at Cloud9: ["the more comps you show, the easier it is to anti you"](https://esports.gg/news/valorant/mce-comp-changes-strategy-creation-impact-of-cloud9-newest-players/). Teams change agents, so every habit now says whether the agent was played last time.
- Cloud9's [brief for this category](https://cloud9.devpost.com/details/submission-specifics) puts placed gadgets first, so we added the Setups page.

Two backed up choices we had already made:

- mini, Fnatic: no team reads ["fifty pages of anti-stratting"](https://upcomer.com/brainiacs-unite-understanding-the-role-of-an-analyst-in-valorant/). The page holds three habits at most.
- kaplan, Sentinels: ["What did we show today that they can capitalize on?"](https://www.esports.net/news/valorant/sentinels-kaplan-interview-pre-vct-madrid-final/) Cloud9 has its own page.

## Run it

Python 3.13 or newer. Node 22 is needed only for the tests.

```bash
pip install -r requirements.txt
python -m firsttell.build --sample      # invented data, no download needed
python -m http.server 8000 -d web       # open http://localhost:8000
python -m pytest
```

For the real matches, clone the [hackathon data](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter) next to this folder and accept its license. Then:

```bash
python -m firsttell.ingest              # about 20 minutes, one core
python -m firsttell.build               # about 20 seconds
```

The page uses the real data when it is there and falls back to the labeled sample.

## Method

1. Each match feed becomes one record per round: who cast what, from where, when, and where the spike was planted. Abandoned and invalid maps are dropped.
2. Sites and spots are found by grouping plant and cast positions. The map sketch is drawn only from where players have been, so there is no map art.
3. Only the first 20 seconds count, and only rounds planted after that. Otherwise the tool would be reading the plant itself.
4. A habit must show up in at least 6 rounds of a team's earlier matches and beat that team's usual split. It is then checked on the team's later matches, and the page says if it faded.
5. The live read is a small softmax regression per map. Each sighting adds a visible number of points.
6. The backtest learns from the earlier 70% of rounds and is scored on the rest. One test shuffles the sites and requires the edge to vanish.
7. The Habit sheet is stricter. A habit needs to be right in at least half of its later rounds and beat the usual rate there by 15 points. Small samples are pulled toward the usual rate, and habits with fewer than 5 later rounds always rank last and say so.
8. The final test repeats that whole selection on the oldest 75% of each team's matches and scores it on the newest 25%. Tests check that changing a hidden round never changes which habits are chosen, and that the Python and page rules agree.

Sites and spots are grouped from positions in all matches, plant positions included. As a check, we rebuilt the groups without the hidden matches: 133 of 190 calls right (70%) against 46%, so the grouping does not flatter the result.

Site letters are in `firsttell/site_letters.json`, left to right as attackers see the map. Each was matched by comparing where the spike was planted with the site coordinates listed by [valorant-api.com](https://valorant-api.com). A map with no entry shows left and right.

## Built with JetBrains Junie

Junie CLI wrote the Habit sheet, the Setups page, both hidden-match tests and the options under each habit, and reworked the Proof page and Live read: 19 prompts, one commit each. The prompts, what it caught and what it missed are in [AI_SHOWCASE.md](AI_SHOWCASE.md). The data pipeline and the first version of the other pages were written with Claude.

## Data

Match data is licensed for this hackathon only. It is never committed: `cache/` and `web/data/` are git-ignored, and a test checks this. The demo shows a few example rounds per habit and five drill rounds per map, about 1.3% of the rounds read. Setups are published only as totals. Match data provided by GRID, © GRID eSports GmbH and Riot Games, Inc. Ability positions © 2026 Cloud9 Esports, Inc. Rival Report isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Not endorsed by Cloud9, JetBrains or GRID.

The code is under the MIT license.
