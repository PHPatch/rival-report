# How we built Rival Report with Junie

Junie CLI 26.12.2, with the free Junie Lite model, wrote the Habit sheet, the Setups page, both hidden-match tests and the options under each habit, and reworked the Proof page and Live read. It took 19 prompts, one commit each. The data pipeline and the first version of the Report, Live read, Drill and Proof pages were written with Claude, outside JetBrains tools. Claude also ran Junie and reviewed its work under PHPatch's direction. Junie only saw invented sample data. The match data license allows AI tools that don't train on the data, and we hadn't confirmed that for the free model.

## Every prompt and its commit

| Prompt | What it asked for | Diff |
|---|---|---|
| [1](docs/junie/p1.txt) | The Habit sheet page | [5012fca](https://github.com/PHPatch/rival-report/commit/5012fca) |
| [2](docs/junie/p2.txt) | See, expect and do lines, with numbered spots | [4b66505](https://github.com/PHPatch/rival-report/commit/4b66505) |
| [3](docs/junie/p3.txt) | One-page print | [d6cbac6](https://github.com/PHPatch/rival-report/commit/d6cbac6) |
| [4](docs/junie/p4.txt) | Review your own numbers | [e69c88b](https://github.com/PHPatch/rival-report/commit/e69c88b) |
| [5](docs/junie/p5.txt) | Fixes from our review | [07615ad](https://github.com/PHPatch/rival-report/commit/07615ad) |
| [6](docs/junie/p6.txt) | Print and phone layout | [3ec7119](https://github.com/PHPatch/rival-report/commit/3ec7119) |
| [7](docs/junie/p7.txt) | A stricter rule, and Cloud9's own page | [ef31a7d](https://github.com/PHPatch/rival-report/commit/ef31a7d) |
| [8](docs/junie/p8.txt) | The list of teams and maps to start with | [da6fd78](https://github.com/PHPatch/rival-report/commit/da6fd78) |
| [9](docs/junie/p9.txt) | A final test on hidden matches | [77b3d10](https://github.com/PHPatch/rival-report/commit/77b3d10) |
| [10](docs/junie/p10.txt) | Small samples last and labeled | [8332671](https://github.com/PHPatch/rival-report/commit/8332671) |
| [11](docs/junie/p11.txt) | Proof page, with numbers that agree | [86beb9d](https://github.com/PHPatch/rival-report/commit/86beb9d) |
| [12](docs/junie/p12.txt) | A simpler Live read | [3f3ae89](https://github.com/PHPatch/rival-report/commit/3f3ae89) |
| [13](docs/junie/p13.txt) | The new name | [352f300](https://github.com/PHPatch/rival-report/commit/352f300) |
| [14](docs/junie/p14.txt) | Two options under each habit | [33d2fb9](https://github.com/PHPatch/rival-report/commit/33d2fb9) |
| [15](docs/junie/p15.txt) | Strict judge review, ten fixes | [e99be14](https://github.com/PHPatch/rival-report/commit/e99be14) |
| [16](docs/junie/p16.txt) | Plainer wording | [9ad340d](https://github.com/PHPatch/rival-report/commit/9ad340d) |
| [17](docs/junie/p17.txt) | Clean team names | [ad3d856](https://github.com/PHPatch/rival-report/commit/ad3d856) |
| [18](docs/junie/p18.txt) | Where a team sets up on defense, with its own hidden test | [0e839b1](https://github.com/PHPatch/rival-report/commit/0e839b1) |
| [19](docs/junie/p19.txt) | The Setups page and the agent check | [43c1983](https://github.com/PHPatch/rival-report/commit/43c1983) |

Two session logs, as Junie printed them: [prompt 9](docs/junie/logs/p9.log), the hidden-match test, and [prompt 18](docs/junie/logs/p18.log), the setups engine.

## Where Junie earned its place

- **It doubted its own numbers.** Prompt 4 asked it to review the sheet as a skeptical coach. It found that the advice mixed early and later rounds while the rest of the sheet used later rounds only. It wrote a failing test, then fixed the code.
- **It built the test that could have sunk the idea.** The sheet's "8 of 9 later rounds" helped choose the habit, so it was never independent proof. Prompt 9 asked for a final test on hidden matches, tests first. On the real matches it gave 65%, where the teams went to those sites 46% of the time anyway. Our own rough scripts, with other ways of splitting the matches, had given 58 to 70% against 44 to 48%.
- **It worked test first when asked.** From the log of prompt 17, shortened:

```text
Updated tests/test_engine.py
! pytest -q tests/test_engine.py::test_display_teams_clean_names_...
  1 error in 0.66s
Updated firsttell/build.py
! pytest -q tests/test_engine.py::test_display_teams_clean_names_...
  1 passed in 0.15s
! pytest -q
  29 passed in 2.80s
```

- **It built a second engine from one page of rules.** Prompt 18 described setups, how to test them and what to keep out of the data files. Claude had already tried the idea in a rough script on the real matches: 46% against 25%. Junie's version, which never saw a real match, gave 45% against 24%. Our own review then found that its "rounds" were checks, since one round can test two or three setups. Claude split the counts, then added a comparison that flattered the rule: it gave plain counting more, weaker picks. Our review caught that too. Compared fairly, plain counting gets 44%, so the rule's real value is telling a coach which teams to plan around (46% against 30%).

## What it got wrong, and how we caught it

- **Real data showed what samples hid.** "3 of 3" outranked bigger samples, and some team names appeared twice. Junie's invented teams had neither problem.
- **It never looked at the screen.** Prompt 12 added keyboard focus to the Live read. In a real browser the focus outline covered the map in black. Every test passed. Claude found it in a screenshot and fixed it, along with a cut-off table on phones.
- **Our prompt was the bug, twice.** Prompt 7 replaced a rule we had set too soft. Prompt 14 asked for a "Counted" or "Calculated" label on every number. Junie did exactly that, and the page became hard to read. Prompt 16 took the labels out.

## What we'd tell another team

1. Ask the agent to review its own numbers. It was our best prompt, and it cost one sentence.
2. Have the agent build the test that could prove you wrong, then publish the number and the sample size.
3. Then look at the page yourself, on real data and on a phone. Passing tests say nothing about how it reads.
4. One prompt, one commit. When a rule turns out wrong, you can see which prompt set it.
