// Pure logic shared by the pages and the tests. No DOM here.

/** Probability per site: the team's usual split plus the weight of each thing seen. */
export function read(model, prior, seen) {
  const z = prior.map((p, s) => Math.log(p) + model.bias[s] +
    seen.reduce((sum, f) => sum + (model.weights[f]?.[s] ?? 0), 0));
  const top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top));
  const total = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / total);
}

export const best = (p) => p.indexOf(Math.max(...p));

/** How far one sighting moves the final read, in points toward the leading site. */
export function push(model, prior, seen, feature) {
  const all = read(model, prior, seen);
  const s = best(all);
  const without = read(model, prior, seen.filter((f) => f !== feature));
  return { site: s, points: Math.round((all[s] - without[s]) * 100) };
}

export const pct = (k, n) => (n ? Math.round((100 * k) / n) : 0);
export const title = (slug) =>
  slug === "fight" ? "First fight" : slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** The three held habits with the strongest cautious later-match record. */
export function sheet(team) {
  return (team?.tells ?? [])
    .filter((tell) => tell.status === "held" && tell.check[1] > 0 && 2 * tell.check[0] >= tell.check[1])
    .sort((a, b) => {
      const score = (tell) => (tell.check[0] + 4 * (tell.base_check ?? 0)) / (tell.check[1] + 4);
      return score(b) - score(a) || b.check[1] - a.check[1];
    })
    .slice(0, 3);
}

export function sheetExpectation(tell, sites) {
  const expectation = `${sites[tell.site]}, ${tell.check[0]} of ${tell.check[1]} later rounds, usually ${Math.round(tell.base_check * 100)}%`;
  return tell.check[1] < 5 ? `${expectation}. Small sample` : expectation;
}

export function sheetDo(tell, sites, homeTeam = false) {
  if (homeTeam) return "Break the habit: show this, then go somewhere else at least once a half.";
  const site = sites[tell.site].toLowerCase();
  const lean = site.replace(" site", "");
  return tell.check[1] < 5
    ? `Lean ${lean}, but stay ready to turn.`
    : `Lean ${lean}, keep one player home.`;
}

export const sheetWindow = (window) => `in the first ${Math.floor(window)} ${Math.floor(window) === 1 ? "second" : "seconds"}`;

export const sheetTitle = (team) => team?.name?.startsWith("Cloud9") ? "What we give away" : "Tell sheet";

const cleanSpotName = (name) => name.replace(/ \(\d+\)$/, "");

export function sheetSpotLabel(tell, tells, zones, number) {
  const name = cleanSpotName(zones[tell.zone].name);
  const matchingZones = new Set(tells
    .filter((item) => cleanSpotName(zones[item.zone].name) === name)
    .map((item) => item.zone));
  return matchingZones.size > 1 ? `${name} (spot ${number + 1} on the board)` : name;
}

export function sheetMarkerPositions(tells, zones) {
  const groups = new Map();
  tells.forEach((tell, i) => groups.set(tell.zone, [...(groups.get(tell.zone) ?? []), i]));
  return tells.map((tell, i) => {
    const [x, y] = zones[tell.zone].at;
    const group = groups.get(tell.zone);
    const offset = (group.indexOf(i) - (group.length - 1) / 2) * 0.052;
    return { x: x + offset, y, number: i + 1 };
  });
}

export function advice(tell, sites) {
  const k = tell.found[0] + tell.check[0], n = tell.found[1] + tell.check[1];
  const site = sites[tell.site].toLowerCase();
  if (tell.status === "faded") return "Do not act on this: it stopped working in later matches.";
  if (tell.status === "new") return `Watch for it, but do not rotate on it yet: too few later rounds.`;
  const miss = n - k;
  return `Lean ${site.replace(" site", "")} when you see it. ${miss ? `It was wrong in ${miss} of ${n} rounds, so keep one player home.` : `It has not been wrong yet in ${n} rounds, but keep one player home.`}`;
}
