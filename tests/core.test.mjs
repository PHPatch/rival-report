// Run by pytest: node tests/core.test.mjs <map.json>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { read, push, title, advice, pct } from "../web/core.js";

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
assert.match(advice({ ...t, status: "faded" }, ["Left site", "Right site"]), /Do not act/);
console.log("page logic ok");
