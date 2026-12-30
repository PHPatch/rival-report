# How Junie built the Tell sheet

Draft notes, Dec 30, 2026. The first version of First Tell (Report, Live read, Drill, Proof) was written with Claude, outside JetBrains tools. The Tell sheet was written by Junie CLI 26.12.2 with the free Junie Lite model, in eight prompts (`docs/junie/`), one commit each. Claude ran Junie and reviewed its work under PHPatch's direction. Junie only saw invented sample data.

What happened:
1. Prompts 1 to 3: the page, the "If you see / Expect / Do" lines, and the one-page print.
2. Prompt 4 asked Junie to doubt its own numbers. It found that "Do" mixed early and later rounds while the rest of the sheet used later rounds only. It wrote a failing test, then fixed it.
3. Prompt 5: our review on real matches found what Junie's missed. "3 of 3" outranked bigger samples, and a habit right less than half the time still said "Lean left".
4. Prompt 6: the printed page was mostly empty, so the board now fills it.
5. Prompt 7: we had set a bad rule ourselves. Habits that barely beat the usual rate made the sheet. A habit must now beat the usual rate by 15 points.
6. Prompt 8: most pages have no habit to show, so Junie added a list that takes a coach straight to the ones that do.
