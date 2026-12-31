# How Junie built the Habit sheet

The first version of Rival Report (Report, Live read, Drill, Proof) was written with Claude, outside JetBrains tools. The Habit sheet was written by Junie CLI 26.12.2 with the free Junie Lite model, in eight prompts (`docs/junie/`), one commit each. Claude ran Junie and reviewed its work under PHPatch's direction. Junie only saw invented sample data.

## What happened

1. Prompts 1 to 3: the page, the "If you see / Expect / Do" lines, and the one-page print.
2. Prompt 4 asked Junie to doubt its own numbers. It found that "Do" mixed early and later rounds while the rest of the sheet used later rounds only. It wrote a failing test, then fixed it.
3. Prompt 5: our review on real matches found what Junie's missed. "3 of 3" outranked bigger samples, and a habit right less than half the time still said "Lean left".
4. Prompt 6: the printed page was mostly empty, so the board now fills it.
5. Prompt 7: we had set a bad rule ourselves. Habits that barely beat the usual rate made the sheet. A habit must now beat the usual rate by 15 points.
6. Prompt 8: most pages have no habit to show, so Junie added a list that takes a coach straight to the ones that do.

## What we would tell another team

- Ask the agent to review its own numbers. It was our best prompt, and it cost one sentence.
- Then check the page on real data yourself. Junie worked on invented teams, so it could not see that a tiny perfect sample would rank first in practice.
- One prompt, one commit. When a rule turned out wrong, it was easy to see which prompt had set it.

After Junie's last prompt we found one more gap by using the page: for some teams the Live read leans to a different site than the Habit sheet, because it learns from every team on the map. Claude added a line that says so. A later fix also gave the maps smooth outlines and real site letters.
