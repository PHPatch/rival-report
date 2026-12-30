// Run by pytest: node tests/core.test.mjs <map.json>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { read, push, title, advice, pct, sheet, sheetExpectation } from "../web/core.js";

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
assert.match(advice({ ...t, found: [10, 10], check: [9, 11] }, ["Left site", "Right site"], true), /2 of 11 later rounds/);
assert.match(advice({ ...t, status: "faded" }, ["Left site", "Right site"]), /Do not act/);
assert.equal(sheetExpectation({ site: 0, found: [10, 10], check: [9, 11], base: 0.46 }, ["Left site", "Right site"]),
  "Left site, 9 of 11 later rounds, usually 46%");
const habit = (ability, status, right, rounds) => ({ ability, status, check: [right, rounds] });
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
console.log("page logic ok");
