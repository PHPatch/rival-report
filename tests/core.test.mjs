// Run by pytest: node tests/core.test.mjs <map.json>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  read, push, title, pct, sheet, ownHabits, sheetScore, startHere, sheetExpectation, whatIf,
  sheetIsHome, sheetIntro, sheetIfLabel, sheetEmptyMessage,
  sheetTitle, sheetSpotLabel, sheetMarkerPositions, sheetSampleLabel, sheetIsOld, outline,
  usualRateLabel, calibrationSummary, finalTestSummary, liveOptions,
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
assert.equal(sheetExpectation({ site: 0, found: [10, 10], check: [9, 11], base_check: 0.46 }, ["Left site", "Right site"]),
  "Counted: Left site in 9 of 11 later rounds. Calculated: Usually 46% in later matches");
assert.equal(usualRateLabel(0.46, "earlier matches"), "Usually 46% in earlier matches");
assert.equal(usualRateLabel(0.46, "later matches"), "Usually 46% in later matches");
assert.equal(usualRateLabel(0.46, "all rounds"), "Usually 46% in all rounds");
assert.equal(calibrationSummary([
  [0.5, 100, 40, 60], [0.6, 100, 70, 65], [0.7, 30, 15, 18], [0.8, 19, 0, 18],
]), "Counted: It was too sure in 2 of 3 ranges with at least 20 rounds. Calculated: the largest gap was 20 percentage points.");
assert.equal(calibrationSummary([]), "Counted: No ranges had at least 20 rounds to check calibration.");
assert.equal(finalTestSummary({ habits: 2, rounds: 10, right: 7, expected: 4.2 }),
  "Counted: 2 habits from the Habit sheet; the predicted site was hit in 7 of 10 held-back rounds. Calculated: 70% right, compared with each team's usual site rate of 42%. The held-back matches were not used to choose the habits.");
assert.equal(finalTestSummary({ habits: 0, rounds: 0, right: 0, expected: 0 }), "");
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
assert.equal(sheetExpectation({ site: 1, check: [3, 4], base_check: 0.625 }, ["Left site", "Right site"]),
  "Counted: Right site in 3 of 4 later rounds. Calculated: Usually 63% in later matches. Small sample");
assert.deepEqual(whatIf({ site: 0, check: [4, 5], base_check: 0.4 }, ["Left site", "Right site"]), [
  { label: "Lean left", kind: "Counted", text: "would have been right in 4 of 5 later rounds." },
  { label: "Play your normal defense", kind: "Calculated", text: "they go to Left site 40% of the time anyway." },
  { label: "If the read is wrong", kind: "Counted", text: "it missed in 1 of 5 rounds, so keep one player home." },
]);
assert.equal(whatIf({ site: 1, check: [2, 5], base_check: 0.25 }, ["Left site", "Right site"])[2].text,
  "it missed in 3 of 5 rounds, so keep one player home.");
assert.equal(whatIf({ site: 0, check: [0, 1], base_check: 0.5 }, ["Left site", "Right site"])[2].text,
  "it missed in 1 of 1 round, so keep one player home.");
assert.equal(whatIf({ site: 0, status: "faded", check: [2, 5], base_check: 0.4 }, ["Left site", "Right site"])[0].label,
  "Past lean left");
assert.equal(whatIf({ site: 0, status: "new", check: [0, 0], base_check: 0.4 }, ["Left site", "Right site"])[0].label,
  "Unconfirmed lean left");
assert.deepEqual(whatIf({ site: 0, check: [2, 2], base_check: 0.5 }, ["Left site", "Right site"])[2], {
  label: "If the read is wrong", kind: "Counted", text: "it has not missed yet, but 2 rounds is not many.",
});
assert.deepEqual(whatIf({ site: 0, check: [1, 1], base_check: 0.5 }, ["Left site", "Right site"])[2], {
  label: "If the read is wrong", kind: "Counted", text: "it has not missed yet, but 1 round is not many.",
});
assert.deepEqual(whatIf({ site: 0, check: [0, 0], base_check: 0.5 }, ["Left site", "Right site"]), [
  { label: "Lean left", kind: "Counted", text: "there are no later rounds to check this against." },
  { label: "Play your normal defense", kind: "Calculated", text: "they go to Left site 50% of the time anyway." },
  { label: "If the read is wrong", kind: "Counted", text: "there are no later rounds to count misses in." },
]);
assert.deepEqual(whatIf({ site: 0, check: [4, 5], base_check: 0.4 }, ["Left site", "Right site"], true), [
  { label: "If they notice", kind: "Counted", text: "the read would have been right in 4 of 5 later rounds." },
  { label: "If you change it up", kind: "Calculated", text: "we went to Left site 40% of the time anyway." },
  { label: "If they read it wrong", kind: "Counted", text: "they missed in 1 of 5 rounds, so keep one player home." },
]);
assert.equal(sheetIntro(20), "Up to three habits from the first 20 seconds. Each one passed a check on later matches.");
assert.equal(sheetSampleLabel(habit("small", "held", 3, 4)), "Small sample");
assert.equal(sheetSampleLabel(habit("enough", "held", 3, 5)), "");
assert.equal(sheetIsOld({ to: "2026-03-30" }, "2026-12-31"), true);
assert.equal(sheetIsOld({ to: "2026-03-31" }, "2026-12-31"), false);
assert.equal(sheetIsOld({ to: "2026-04-01" }, "2026-12-31"), false);
assert.equal(sheetIsHome({ name: "Cloud9 Academy" }), true);
assert.equal(sheetIfLabel({ name: "Cloud9 Academy" }), "If we show:");
assert.equal(sheetIfLabel({ name: "Other team" }), "If you see:");
assert.equal(sheetEmptyMessage({ name: "Cloud9 Academy", matches: 12 }), "No clear habit found. Counted: 12 matches.");
assert.equal(sheetEmptyMessage({ name: "Cloud9 Academy", matches: 1 }), "No clear habit found. Counted: 1 match.");
assert.equal(sheetEmptyMessage({ name: "Other team" }), "No early habit passed the sheet rule. Keep your normal defense.");
assert.equal(sheetTitle({ name: "Cloud9 Academy" }, "ascent"), "Our habits on Ascent: what we give away");
assert.equal(sheetTitle({ name: "Other team" }, "lotus"), "Other team's habits on Lotus");
assert.match(shell, /<title>Rival Report<\/title>/);
assert.match(shell, /<h1>Rival Report<\/h1>/);
assert.match(shell, /Which of your opponent's habits will still be true next match\?/);
assert.match(shell, />Habit sheet<\/a>/);
assert.doesNotMatch(`${shell}\n${app}`, /First Tell|Tell sheet/);
assert.match(app, /Rival Report/);
assert.ok(app.includes("Counted: You got ${d.you} of ${m.drill.length} right. Rival Report got ${d.tool}."));
assert.equal([...app.matchAll(/whatIfBox\(x,/g)].length, 2);
assert.match(app, /t\.tells\.map\(\(x, i\) => card\(x, i, t\)\)/);
assert.match(app, /function card\(x, i, team\)/);
assert.equal([...app.matchAll(/\$\{evidenceNote\}/g)].length, 3);
assert.match(app, /Counted = straight from rounds; Calculated = a rate or an average\./);
assert.match(app, /The data does not show why a team did something, or where players stood between events\./);
assert.doesNotMatch(app, /Break the habit: show these/);
assert.match(app, /role="alert"/);
assert.match(app, /tabindex="0" role="region" aria-label="Latest habit rounds"/);
assert.match(app, /role="\$\{interactive \? "group" : "img"\}"/);
assert.match(app, /Some other map files could not be loaded/);
assert.match(app, /Could not load \$\{title\(mapId\)\} map data/);
assert.match(app, /Calculated: \$\{Math\.round\(p\[s\] \* 100\)\}%/);
assert.match(app, /Counted: You got \$\{d\.you\} of \$\{m\.drill\.length\}/);
assert.match(app, /Calculated: A blind call is correct 50% of the time on a two-site map and about 33% on a three-site map\./);
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
assert.match(readme, /“What if\?” comparison/i);
assert.doesNotMatch(readme, /what to do/i);
const phoneRules = style.slice(style.indexOf("@media(max-width:600px)"), style.indexOf("@media(prefers-reduced-motion"));
assert.match(phoneRules, /\.what-if/);
assert.match(style, /nav\{[^}]*flex-wrap:wrap/);
assert.match(style, /\.tell \.top\{[^}]*flex-wrap:wrap/);
assert.match(style, /\.board svg\{[^}]*height:2\.8in/s);
assert.match(style, /\.what-if\{[^}]*font-size:8pt/s);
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
console.log("page logic ok");
