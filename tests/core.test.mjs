// Run by pytest: node tests/core.test.mjs <map.json>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  read, push, title, advice, pct, sheet, sheetExpectation, sheetDo, sheetWindow,
  sheetTitle, sheetSpotLabel, sheetMarkerPositions,
} from "../web/core.js";

const m = JSON.parse(readFileSync(process.argv[2]));
assert.ok(m.drill.length > 5);
for (const d of m.drill) {
  read(m.model, d.prior, d.seen).forEach((v, i) => assert.ok(Math.abs(v - d.read[i]) < 2e-3, `${v} vs ${d.read[i]}`));
}
const p = read(m.model, [0.5, 0.5], ["never-seen@99"]);
assert.ok(Math.abs(p[0] + p[1] - 1) < 1e-9);
assert.equal(push(m.model, [0.5, 0.5], ["never-seen@99"], "never-seen@99").points, 0);
assert.equal(title("dark-cover"), "Dark Cover");
assert.equal(pct(1, 0), 0);
const t = { site: 0, found: [9, 10], check: [5, 6], status: "held" };
assert.match(advice(t, ["Left site", "Right site"]), /Lean left .* 2 of 16/);
assert.match(advice({ ...t, found: [10, 10], check: [9, 11] }, ["Left site", "Right site"]), /2 of 21 rounds/);
assert.match(advice({ ...t, status: "faded" }, ["Left site", "Right site"]), /Do not act/);
assert.equal(sheetExpectation({ site: 0, found: [10, 10], check: [9, 11], base_check: 0.46 }, ["Left site", "Right site"]),
  "Left site, 9 of 11 later rounds, usually 46%");
const habit = (ability, status, right, rounds, base_check = 0.5, zone = 0) => ({
  ability, status, check: [right, rounds], base_check, zone, site: 0,
});
const team = { tells: [
  habit("rate-tie-smaller", "held", 8, 10),
  habit("rate-tie-larger", "held", 16, 20),
  habit("second-rate", "held", 15, 20),
  habit("third-rate", "held", 6, 10),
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
  habit("fewer-later-rounds", "held", 1, 2, 0.65),
  habit("more-later-rounds", "held", 4, 8, 0.8),
] }).map((x) => x.ability), ["more-later-rounds", "fewer-later-rounds"]);
assert.deepEqual(sheet({ tells: [
  habit("below-half", "held", 4, 10),
  habit("exactly-half", "held", 5, 10),
] }).map((x) => x.ability), ["exactly-half"]);
assert.equal(sheetExpectation({ site: 1, check: [3, 4], base_check: 0.625 }, ["Left site", "Right site"]),
  "Right site, 3 of 4 later rounds, usually 63%. Small sample");
assert.equal(sheetDo({ site: 0, check: [9, 11] }, ["Left site", "Right site"]),
  "Lean left, keep one player home.");
assert.equal(sheetDo({ site: 1, check: [3, 4] }, ["Left site", "Right site"]),
  "Lean right, but stay ready to turn.");
assert.equal(sheetDo({ site: 0, check: [9, 11] }, ["Left site", "Right site"], true),
  "Break the habit: show this, then go somewhere else at least once a half.");
assert.equal(sheetWindow(20), "in the first 20 seconds");
assert.equal(sheetTitle({ name: "Cloud9 Academy" }), "What we give away");
assert.equal(sheetTitle({ name: "Other team" }), "Tell sheet");
const sameSpot = [habit("one", "held", 8, 10, 0.5, 0), habit("two", "held", 7, 10, 0.5, 0)];
assert.equal(sheetMarkerPositions(sameSpot, [{ at: [0.5, 0.5] }])[0].x,
  0.5 - 0.026);
assert.equal(sheetMarkerPositions(sameSpot, [{ at: [0.5, 0.5] }])[1].x,
  0.5 + 0.026);
const sameNameZones = [{ name: "A Main", at: [0.2, 0.3] }, { name: "A Main", at: [0.7, 0.3] }];
const sameNameTells = [habit("one", "held", 8, 10, 0.5, 0), habit("two", "held", 7, 10, 0.5, 1)];
assert.equal(sheetSpotLabel(sameNameTells[1], sameNameTells, sameNameZones, 1), "A Main (spot 2 on the board)");
console.log("page logic ok");
