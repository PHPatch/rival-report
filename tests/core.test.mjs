// Run by pytest: node tests/core.test.mjs <map.json>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  read, push, title, pct, sheet, ownHabits, sheetScore, startHere, reportCardLines, listHabitSummary, whatIf,
  sheetIsHome, sheetIntro, sheetIfLabel, sheetEmptyMessage,
  sheetTitle, sheetSpotLabel, sheetMarkerPositions, sheetSampleLabel, sheetIsOld, outline,
  shortName, possessive, calibrationSummary, finalTestSummary, finalTestDetails, setupTeams, setupsTestDetails, setupsTestLimit, setupsTestValue, setupsNote, openingSheet, range, hiddenNote, defaultSheetMap, liveOptions,
  setupHeat, setupAbilities, setupStats, setupCoverSummary, setupTitle, setupAgentCheck, gadgetName,
  busiestSetupSpots,
} from "../web/core.js";

const m = JSON.parse(readFileSync(process.argv[2]));
const shell = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../web/app.js", import.meta.url), "utf8");
const style = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
assert.equal(m.drill.length, 5);
for (const d of m.drill) {
  read(m.model, d.prior, d.seen).forEach((v, i) => assert.ok(Math.abs(v - d.read[i]) < 2e-3, `${v} vs ${d.read[i]}`));
}
const p = read(m.model, [0.5, 0.5], ["never-seen@99"]);
assert.ok(Math.abs(p[0] + p[1] - 1) < 1e-9);
assert.equal(push(m.model, [0.5, 0.5], ["never-seen@99"], "never-seen@99").points, 0);
assert.equal(title("dark-cover"), "Dark Cover");
assert.equal(pct(1, 0), 0);
assert.deepEqual(range(119, 182), [58, 72]);
assert.match(hiddenNote({ right: 119, calls: 182 }), /right 65% of the time/);
assert.equal(hiddenNote(undefined), "");
assert.equal(shortName("Team Red (Jun 2026)"), "Team Red");
assert.equal(possessive("Foxes"), "Foxes'");
assert.equal(whatIf({ site: 0, status: "held", check: [1, 1] }, ["A site"])[0].text, "right in 1 of 1 later round.");
assert.equal(calibrationSummary([
  [0.5, 100, 40, 60], [0.6, 100, 70, 65], [0.7, 30, 15, 18], [0.8, 19, 0, 18],
]), "It was too sure in 2 of 3 ranges with at least 20 rounds; the largest gap was 20 percentage points.");
assert.equal(calibrationSummary([]), "No ranges had at least 20 rounds to check calibration.");
assert.equal(finalTestSummary({ habits: 2, calls: 10, rounds: 9, right: 7, expected: 4.2 }),
  "We hid each team's newest matches, then checked the sheet: 70% right.");
assert.equal(finalTestSummary({ habits: 58, calls: 182, rounds: 169, right: 119, expected: 83.72 }),
  "We hid each team's newest matches, then checked the sheet: 65% right.");
assert.equal(finalTestDetails({ habits: 58, calls: 182, rounds: 169, right: 119, expected: 83.72 }),
  "Right in 119 of 182 calls, made by 58 habits on 169 rounds. That is a small test: the true rate is probably between 58% and 72%. The teams went to those sites 46% of the time anyway.");
assert.equal(finalTestSummary({ habits: 0, calls: 0, rounds: 0, right: 0, expected: 0 }), "");
const liveModel = { bias: [0, 0], weights: Object.fromEntries(
  Array.from({ length: 11 }, (_, i) => [`ability-${i}@0`, [i / 10, -i / 10]])
    .concat([["other-zone@1", [1, -1]]]),
) };
const liveChoices = liveOptions(liveModel, [0.5, 0.5], ["ability-10@0"], 0, ["ability-0@0"]);
assert.deepEqual(liveChoices.features, [
  "ability-9@0", "ability-8@0", "ability-7@0", "ability-6@0", "ability-5@0",
  "ability-4@0", "ability-3@0", "ability-2@0", "ability-0@0",
]);
assert.ok(!liveChoices.features.includes("ability-10@0"), "don't offer an ability already seen");
assert.equal(liveChoices.hasMore, true);
const allLiveOptions = liveOptions(liveModel, [0.5, 0.5], ["ability-10@0"], 0, ["ability-0@0"], true);
assert.equal(allLiveOptions.features.length, 10);
assert.equal(allLiveOptions.hasMore, false);
assert.ok(!allLiveOptions.features.some((feature) => feature.endsWith("@1")));
const setupFixture = {
  grid: 4, agents: ["cypher", "killjoy"], abilities: ["trapwire", "turret"],
  rows: [
    [0, 0, 1, 1, 12, 4], [0, 0, 2, 1, 3, 2],
    [1, 1, 1, 1, 20, 10], [1, 1, 2, 1, 8, 6],
  ],
  all_rows: [[1, 1, 25, 14], [2, 1, 8, 7]],
  agent_rows: [
    [[1, 1, 12, 4], [2, 1, 3, 2]], [[1, 1, 20, 10], [2, 1, 8, 6]],
  ],
  ability_rows: [
    [[1, 1, 12, 4], [2, 1, 3, 2]], [[1, 1, 20, 10], [2, 1, 8, 6]],
  ],
};
assert.deepEqual(setupHeat(setupFixture).map(({ x, y, count }) => [x, y, count]), [
  [1, 1, 25], [2, 1, 8],
]);
assert.deepEqual(setupHeat(setupFixture, "cypher").map(({ x, y, count }) => [x, y, count]), [
  [1, 1, 12], [2, 1, 3],
]);
assert.deepEqual(setupHeat(setupFixture, "killjoy", "turret", true).map(({ x, y, count }) => [x, y, count]), [
  [1, 1, 10], [2, 1, 6],
]);
assert.deepEqual(setupHeat(setupFixture, "cypher", "", true).map(({ x, y, count }) => [x, y, count]), [
  [1, 1, 4], [2, 1, 2],
]);
assert.deepEqual(setupHeat(setupFixture, "", "turret").map(({ x, y, count }) => [x, y, count]), [
  [1, 1, 20], [2, 1, 8],
]);
assert.deepEqual(setupAbilities(setupFixture, "cypher"), ["trapwire"]);
assert.deepEqual(setupAbilities(setupFixture), ["trapwire", "turret"]);
assert.deepEqual(setupStats({ found: [12, 26], check: [15, 23], other: [13, 100] }), {
  count: 27, rounds: 49, percent: 55, laterCount: 15, laterRounds: 23, otherPercent: 13,
});
assert.equal(setupCoverSummary({ "A site": 0.22, "B site": 0.24 }, ["A site", "B site"]),
  "They cover the sites about evenly.");
assert.equal(setupCoverSummary({ "A site": 0.22, "B site": 0.31 }, ["A site", "B site"]),
  "They place least near A site: 22% of rounds.");
assert.equal(setupCoverSummary({ "A site": 0.22, "B site": 0.31 }, ["A site", "B site"], true),
  "We place least near A site: 22% of rounds.");
assert.equal(setupCoverSummary({ "A site": 0.22, "B site": 0.25, "C site": 0.4 }, ["A site", "B site", "C site"]),
  "They cover the sites about evenly.");
assert.equal(setupCoverSummary({ "A site": 0, "B site": 0 }, ["A site", "B site"]),
  "They have no recorded site coverage yet.");
assert.equal(setupTitle({ name: "Cloud9" }, "haven"), "Our setups on Haven: what rivals can prepare for");
assert.equal(setupTitle({ name: "Team Red (May 2026)" }, "haven"), "Where Team Red sets up on Haven");
assert.equal(gadgetName("trapwire"), "Tripwire");
assert.equal(gadgetName("sonic-sensor"), "Sound sensor");
assert.equal(setupAgentCheck({ last_match: { agents: ["omen", "sova"] }, last_match_date: "2026-05-23" }, "dark-cover", { "dark-cover": ["omen"] }),
  "They played Omen in their last match here (May 23, 2026).");
assert.equal(setupAgentCheck({ last_match: { agents: ["sova"] }, last_match_date: "2026-05-23", name: "Cloud9" }, "dark-cover", { "dark-cover": ["omen"] }),
  "We did not play Omen in our last match here (May 23, 2026), so this may not come up.");
assert.equal(setupAgentCheck({ last_match: { defense: ["sova"] }, last_match_date: "2026-05-23" }, "cypher", {}, "setup"),
  "They did not play Cypher in their last match here (May 23, 2026). It may not come back.");
assert.equal(setupAgentCheck({ last_match: { agents: ["omen"] } }, "fight", {}), "");
assert.deepEqual(busiestSetupSpots([{ x: 5, y: 5, count: 8 }, { x: 20, y: 20, count: 3 }], [
  { name: "A left lane (1)", at: [0.2, 0.2] }, { name: "B right lane (1)", at: [0.8, 0.8] },
], 24), [{ name: "A left lane", count: 8 }, { name: "B right lane", count: 3 }]);
const habit = (ability, status, right, rounds, base_check = 0.5, zone = 0) => ({
  ability, status, check: [right, rounds], base_check, zone, site: 0,
});
const team = { tells: [
  habit("rate-tie-smaller", "held", 8, 10),
  habit("rate-tie-larger", "held", 16, 20),
  habit("second-rate", "held", 15, 20),
  habit("third-rate", "held", 7, 10),
  habit("fourth-rate", "held", 5, 10),
  habit("not-held", "faded", 10, 10),
  habit("not-checked", "new", 10, 10),
] };
assert.deepEqual(sheet(team).map((x) => x.ability), ["rate-tie-larger", "rate-tie-smaller", "second-rate"]);
assert.equal(sheet(team).length, 3);
assert.deepEqual(sheet({ tells: [habit("faded", "faded", 8, 10), habit("new", "new", 8, 10)] }), []);

assert.deepEqual(sheet({ tells: [
  habit("tiny-perfect", "held", 3, 3, 0.5),
  habit("larger-sample", "held", 9, 11, 0.5),
] }).map((x) => x.ability), ["larger-sample", "tiny-perfect"]);
assert.deepEqual(sheet({ tells: [
  habit("fewer-later-rounds", "held", 3, 4, 0.5),
  habit("more-later-rounds", "held", 8, 12, 0.5),
] }).map((x) => x.ability), ["more-later-rounds", "fewer-later-rounds"]);
assert.deepEqual(sheet({ tells: [
] }).map((x) => x.ability), []);
assert.deepEqual(sheet({ tells: [
  habit("higher-rate-small-lift", "held", 9, 10, 0.7),
  habit("lower-rate-bigger-lift", "held", 8, 10, 0.5),
] }).map((x) => x.ability), ["lower-rate-bigger-lift", "higher-rate-small-lift"]);
assert.deepEqual(sheet({ tells: [
  habit("exactly-15-points", "held", 65, 100, 0.5),
  habit("under-15-points", "held", 64, 100, 0.5),
  habit("below-half", "held", 4, 10, 0.2),
  habit("at-least-half-and-lift", "held", 5, 10, 0.3),
] }).map((x) => x.ability), ["exactly-15-points", "at-least-half-and-lift"]);
assert.deepEqual(whatIf({ site: 0, check: [4, 5], base_check: 0.4 }, ["Left site", "Right site"]), [
  { label: "Lean Left site", text: "right in 4 of 5 later rounds." },
  { label: "Hold your normal defense", text: "they go there 40% of the time anyway." },
  { label: "If you're wrong", text: "it missed 1 of 5, so keep one player home." },
]);
assert.equal(whatIf({ site: 1, check: [2, 5], base_check: 0.25 }, ["Left site", "Right site"])[2].text,
  "it missed 3 of 5, so keep one player home.");
assert.equal(whatIf({ site: 0, check: [0, 1], base_check: 0.5 }, ["Left site", "Right site"])[2].text,
  "it missed 1 of 1, so keep one player home. Small sample.");
assert.equal(whatIf({ site: 0, status: "faded", check: [2, 5], base_check: 0.4 }, ["Left site", "Right site"])[0].label,
  "Past lean Left site");
assert.equal(whatIf({ site: 0, status: "new", check: [0, 0], base_check: 0.4 }, ["Left site", "Right site"])[0].label,
  "Unconfirmed lean Left site");
assert.deepEqual(whatIf({ site: 0, check: [2, 2], base_check: 0.5 }, ["Left site", "Right site"])[2], {
  label: "If you're wrong", text: "no misses yet, but 2 rounds is a small sample.",
});
assert.deepEqual(whatIf({ site: 0, check: [1, 1], base_check: 0.5 }, ["Left site", "Right site"])[2], {
  label: "If you're wrong", text: "no misses yet, but 1 round is a small sample.",
});
assert.deepEqual(whatIf({ site: 0, check: [0, 0], base_check: 0.5 }, ["Left site", "Right site"]), [
  { label: "Lean Left site", text: "no later rounds to check this against." },
  { label: "Hold your normal defense", text: "they go there 50% of the time anyway." },
  { label: "If you're wrong", text: "no later rounds to count misses in." },
]);
assert.deepEqual(whatIf({ site: 2, check: [4, 5], base_check: 0.34 }, ["A site", "B site", "C site"], true), [
  { label: "What they can read", text: "C site, right in 4 of 5 later rounds." },
  { label: "Without it", text: "we go there 34% of the time." },
  { label: "To break it", text: "show it, then go somewhere else at least once a half." },
]);
assert.equal(whatIf({ site: 0, check: [4, 4], base_check: 0.4 }, ["A site", "B site"])[2].text,
  "no misses yet, but 4 rounds is a small sample.");
assert.doesNotMatch(whatIf({ site: 0, check: [4, 5], base_check: 0.4 }, ["A site", "B site"], true)
  .map((row) => `${row.label}: ${row.text}`).join(" "), /keep one player home/);
assert.deepEqual(reportCardLines({ site: 0, found: [6, 7], check: [4, 4], base: 0.5, base_check: 0.4725 }, ["A site", "B site"]), [
  "A site in 10 of 11 rounds (91%). Usually 49% in the same matches.",
  "Later matches: 4 of 4, small sample",
]);
assert.equal(listHabitSummary({
  map: { map: "haven", sites: ["A site", "B site", "C site"] },
  teamName: "Cloud9",
  firstHabit: { ability: "poison-cloud", site: 2, check: [7, 9], base_check: 0.5 },
}), "Haven, Cloud9: Poison Cloud means C site, 7 of 9 (usually 50%)");
assert.equal(listHabitSummary({
  map: { map: "haven", sites: ["A site", "B site", "C site"] },
  teamName: "Cloud9",
  firstHabit: { ability: "poison-cloud", site: 2, check: [4, 4], base_check: 0.5 },
}), "Haven, Cloud9: Poison Cloud means C site, 4 of 4 (usually 50%), small sample");
assert.equal(sheetIntro(20), "Up to three habits from the first 20 seconds. Each one passed a check on later matches.");
assert.equal(sheetSampleLabel(habit("small", "held", 3, 4)), "Small sample");
assert.equal(sheetSampleLabel(habit("enough", "held", 3, 5)), "");
assert.equal(sheetIsOld({ to: "2026-03-30" }, "2026-12-31"), true);
assert.equal(sheetIsOld({ to: "2026-03-31" }, "2026-12-31"), false);
assert.equal(sheetIsOld({ to: "2026-04-01" }, "2026-12-31"), false);
assert.equal(sheetIsHome({ name: "Cloud9 Academy" }), true);
assert.equal(sheetIfLabel({ name: "Cloud9 Academy" }), "If we show:");
assert.equal(sheetIfLabel({ name: "Other team" }), "If you see:");
assert.equal(sheetEmptyMessage({ name: "Cloud9 Academy", matches: 12 }), "No clear habit found in 12 matches.");
assert.equal(sheetEmptyMessage({ name: "Cloud9 Academy", matches: 1 }), "No clear habit found in 1 match.");
assert.equal(sheetEmptyMessage({ name: "Other team" }), "No early habit passed the sheet rule. Keep your normal defense.");
assert.equal(sheetTitle({ name: "Cloud9 Academy" }, "ascent"), "Our habits on Ascent: what we give away");
assert.equal(sheetTitle({ name: "Other team" }, "lotus"), "Other team's habits on Lotus");
assert.match(shell, /<title>Rival Report<\/title>/);
assert.match(shell, /<h1>Rival Report<\/h1>/);
assert.match(shell, /Know their habits, and which to trust\./);
assert.match(shell, />Habits<\/a>/);
assert.match(shell, /<a href="#sheet">Habits<\/a><a href="#setups">Setups<\/a><a href="#report">Report<\/a>/);
assert.doesNotMatch(`${shell}\n${app}`, /First Tell|Tell sheet/);
assert.match(app, /Rival Report/);
assert.ok(app.includes("You got ${d.you} of ${m.drill.length} right. Rival Report got ${d.tool}."));
assert.equal([...app.matchAll(/whatIfBox\(x,/g)].length, 2);
assert.match(app, /t\.tells\.map\(\(x, i\) => card\(x, i, t\)\)/);
assert.match(app, /function card\(x, i, team\)/);
assert.equal([...app.matchAll(/\$\{evidenceNote\}/g)].length, 4);
assert.match(app, /Every count comes from real rounds, and percentages are worked out from those counts\. The data does not show why a team did something, or where players stood between events\./);
assert.doesNotMatch(app, /(?:Counted|Calculated):|Counted =|Calculated =/);
assert.match(app, /sheetIfLabel\(t\)/);
assert.match(app, /Your options/);
assert.match(app, /<th>Date<\/th><th>Against<\/th><th>Round<\/th><th>Seen at<\/th><th>Planted<\/th>/);
assert.match(app, /Live read: Rival Report was right in/);
assert.doesNotMatch(app, /Break the habit: show these/);
assert.match(app, /role="alert"/);
assert.match(app, /tabindex="0" role="region" aria-label="Latest habit rounds"/);
assert.match(app, /role="\$\{interactive \? "group" : "img"\}"/);
assert.match(app, /Some other map files could not be loaded/);
assert.match(app, /Could not load \$\{title\(mapId\)\} map data/);
assert.match(app, /function loadSetupsMap\(id\)/);
assert.match(app, /\$\{state\.base\}\/setups-\$\{id\}\.json/);
assert.equal([...app.matchAll(/loadSetupsMap\(id\)/g)].length, 2);
assert.match(app, /Setups could not be loaded for this map\./);
assert.match(app, /function setups\(\)/);
assert.match(app, /setupAgentCheck\(team, x\.ability, state\.map\.abilities\)/);
assert.match(app, /class="heat-cell"/);
assert.doesNotMatch(app, /class="heat-cell"[^>]*tabindex/);
assert.match(app, /cell\.addEventListener\("pointerenter", announce\)/);
assert.match(app, /cell\.addEventListener\("click", announce\)/);
assert.match(app, /<label>Agent <select id="setup-agent"/);
assert.match(app, /<label>Gadget <select id="setup-ability"/);
assert.match(app, /<label>Matches <select id="setup-matches"/);
assert.match(app, /Do setups last\?/);
assert.doesNotMatch(app, /Calculated:|Counted:/);
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
assert.match(readme, /hold your normal defense/i);
assert.doesNotMatch(readme, /what to do/i);
const phoneRules = style.slice(style.indexOf("@media(max-width:600px)"), style.indexOf("@media(prefers-reduced-motion"));
assert.match(phoneRules, /\.what-if/);
assert.match(style, /nav\{[^}]*flex-wrap:wrap/);
assert.match(style, /\.tell \.top\{[^}]*flex-wrap:wrap/);
assert.match(style, /\.board svg\{[^}]*height:4in/s);
assert.match(style, /\.what-if\{[^}]*font-size:10.5pt/s);
assert.match(style, /\.proof>section\{min-width:0\}/);
assert.match(style, /\.bars\{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) 40px/);
assert.match(style, /\.proof th,\.proof td\{white-space:normal;overflow-wrap:anywhere\}/);
assert.match(style, /\.setup-filters/);
assert.match(style, /\.two\.setups\{grid-template-columns/);
assert.match(style, /\.two\.setups\{grid-template-columns[^}]*break-inside:avoid/);
assert.match(style, /@media\(max-width:860px\)\{\.setups\{grid-template-columns:minmax\(0,1fr\)\}\}/);
assert.doesNotMatch(style, /\.sheet-meta,\.two,\.board,footer\{break-inside:avoid\}/);
assert.doesNotMatch(app, /advice\(/);
const sameSpot = [habit("one", "held", 8, 10, 0.5, 0), habit("two", "held", 7, 10, 0.5, 0)];
assert.equal(sheetMarkerPositions(sameSpot, [{ at: [0.5, 0.5] }])[0].x,
  0.5 - 0.026);
assert.equal(sheetMarkerPositions(sameSpot, [{ at: [0.5, 0.5] }])[1].x,
  0.5 + 0.026);
const sameNameZones = [{ name: "A Main", at: [0.2, 0.3] }, { name: "A Main", at: [0.7, 0.3] }];
const sameNameTells = [habit("one", "held", 8, 10, 0.5, 0), habit("two", "held", 7, 10, 0.5, 1)];
assert.equal(sheetSpotLabel(sameNameTells[1], sameNameTells, sameNameZones, 1), "A Main (spot 2 on the board)");
const duplicateHabits = { tells: [
  habit("dark-cover", "held", 8, 10, 0.5, 0),
  habit("dark-cover", "held", 9, 10, 0.5, 1),
  habit("dark-cover", "held", 9, 10, 0.5, 2),
  habit("recon-bolt", "held", 9, 10, 0.5, 0),
] };
const duplicateZones = [
  { name: "Left Lane (1)" }, { name: "Left Lane (2)" }, { name: "Mid (1)" },
];
assert.deepEqual(sheet(duplicateHabits, duplicateZones).map((x) => [x.ability, x.site, x.zone]), [
  ["dark-cover", 0, 1], ["dark-cover", 0, 2], ["recon-bolt", 0, 0],
]);

const home = { id: "home", name: "Cloud9 Academy", tells: [habit("home-habit", "held", 7, 10, 0.5)] };
const lower = { id: "lower", name: "Lower Team", tells: [habit("lower-habit", "held", 7, 10, 0.5)] };
const stronger = { id: "stronger", name: "Stronger Team", tells: [habit("strong-habit", "held", 9, 10, 0.5)] };
const empty = { id: "empty", name: "Empty Team", tells: [habit("faded", "faded", 10, 10)] };
const mapOne = { map: "map-one", sites: ["Left site", "Right site"], teams: [lower, home] };
const mapTwo = { map: "map-two", sites: ["A site", "B site"], teams: [empty, stronger] };
const places = startHere([mapOne, mapTwo]);
assert.deepEqual(places.map((x) => [x.map.map, x.teamId, x.teamName]), [
  ["map-one", "home", "Cloud9 Academy"],
  ["map-two", "stronger", "Stronger Team"],
  ["map-one", "lower", "Lower Team"],
]);
assert.equal(places[0].habitCount, 1);
assert.equal(places[0].firstHabit.ability, "home-habit");
assert.equal(places[0].firstHabit, sheet(home)[0]);
assert.equal(sheetScore(stronger.tells[0]), (9 + 4 * 0.5) / (10 + 4) - 0.5);
assert.equal(startHere([{ map: mapOne, teams: [{ id: "many", name: "Many Habits", tells: [
  habit("one", "held", 9, 10, 0.3), habit("two", "held", 8, 10, 0.3),
  habit("three", "held", 7, 10, 0.3), habit("four", "held", 6, 10, 0.3),
] }] }])[0].habitCount, 3);
const listSmall = { id: "list-small", name: "Cloud9 Small", tells: [habit("small", "held", 4, 4, 0)] };
const listLarge = { id: "list-large", name: "Large Sample", tells: [habit("large", "held", 8, 10, 0.5)] };
const listed = startHere([
  { map: "small-map", sites: ["Left site"], zones: [{ name: "Lane" }], teams: [listSmall] },
  { map: "large-map", sites: ["Left site"], zones: [{ name: "Lane" }], teams: [listLarge] },
]);
assert.deepEqual(listed.map((entry) => entry.teamId), ["list-large", "list-small"]);
assert.equal(sheetSampleLabel(listed[1].firstHabit), "Small sample");
const defaultMaps = [
  { map: "first", zones: [], teams: [{ id: "old-c9", name: "Cloud9", tells: [habit("old", "held", 6, 6, 0.2)] }] },
  { id: "best-file", map: "best", zones: [], teams: [{ id: "best-c9", name: "Cloud9", tells: [habit("best", "held", 9, 12, 0.2)] }] },
  { map: "other", zones: [], teams: [{ id: "other", name: "Other", tells: [habit("other", "held", 9, 20, 0.2)] }] },
];
assert.equal(openingSheet(defaultMaps), null);
assert.deepEqual(openingSheet([...defaultMaps, { map: "full", zones: [], teams: [{ id: "rival", name: "Rival", tells: [habit("a", "held", 8, 9, 0.4)] }] }]), { mapId: "full", teamId: "rival" });
assert.deepEqual(defaultSheetMap(defaultMaps), { mapId: "best-file", teamId: "best-c9" });

// The map outline: a square room with a pillar is two closed loops, a speck is none, and nothing strays outside.
const room = [];
for (let x = 10; x < 40; x++) for (let y = 10; y < 40; y++) if (x < 20 || x > 29 || y < 20 || y > 29) room.push([x, y, 1]);
const path = outline([...room, [60, 60, 1]], 96);
assert.equal(path.split("M").length - 1, 2);
assert.equal(path.split("Z").length - 1, 2);
assert.ok(path.match(/[\d.]+/g).every((v) => v > 9 / 96 && v < 41 / 96));
assert.equal(outline([[5, 5, 1]], 96), "");
assert.equal(outline(room, 96, 3), "");
// The live read names the team's own habit, and only once it has been seen in the right spot.
const own = { tells: [{ ...habit("smoke", "held", 9, 10, 0.3), zone: 4 }] };
assert.equal(ownHabits(own, ["smoke@4", "flash@1"]).length, 1);
assert.equal(ownHabits(own, ["smoke@5"]).length, 0);
if (process.argv[3]) {
  const shared = JSON.parse(readFileSync(process.argv[3]));
  assert.deepEqual(sheet({ tells: shared.tells }).map((x) => x.ability), shared.expected);
}
// Teams are suggested only when the agent was played last time, widest gap first.
const came = (id, gap, played) => ({ id, setups: gap ? [{ agent: "cypher", gap }] : [], last_match: { defense: played ? ["cypher"] : ["omen"] } });
assert.deepEqual(setupTeams([came("small", 0.2, true), came("gone", 0.9, false), came("none", 0, true), came("big", 0.5, true)]).map((t) => t.id), ["big", "small"]);
// The opening page prefers a rival with setups to show, then the bigger sample.
const rival = (id, setups, n) => ({ id, name: id, setups, tells: [habit("a", "held", n - 1, n, 0.4)] });
assert.equal(openingSheet([{ map: "m", zones: [], teams: [rival("big", 0, 20), rival("full", 2, 9)] }]).teamId, "full");
const st = { setups: 144, checks: 1978, rounds: 1604, all_checks: 2794, repeated: 894, expected: 468.4, gone: 27, frequent_checks: 2055, frequent_repeated: 895, passed_top_checks: 1630, passed_top_repeated: 747, failed_top_checks: 3154, failed_top_repeated: 939 };
assert.match(setupsTestDetails(st), /894 of 1,978 checks \(45%\), across 1,604 rounds.*24%/);
assert.match(setupsTestValue(st), /895 of 2,055 checks \(44%\).*46% of the time.*nothing passed, 30%/);
assert.match(setupsTestLimit(st), /27 of 144.*894 of 2,794 \(32%\)/);
assert.match(setupsNote(st), /came back 45%/);
assert.equal(setupsNote({ checks: 0 }), "");
console.log("page logic ok");
