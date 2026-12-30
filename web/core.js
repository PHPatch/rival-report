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

/** The three held habits with the strongest later-match record. */
export function sheet(team) {
  return (team?.tells ?? [])
    .filter((tell) => tell.status === "held")
    .sort((a, b) => {
      const aRate = a.check[1] ? a.check[0] / a.check[1] : 0;
      const bRate = b.check[1] ? b.check[0] / b.check[1] : 0;
      return bRate - aRate || b.check[1] - a.check[1];
    })
    .slice(0, 3);
}

export function sheetExpectation(tell, sites) {
  return `${sites[tell.site]}, ${tell.check[0]} of ${tell.check[1]} later rounds, usually ${Math.round(tell.base * 100)}%`;
}

export function advice(tell, sites, laterOnly = false) {
  const k = laterOnly ? tell.check[0] : tell.found[0] + tell.check[0];
  const n = laterOnly ? tell.check[1] : tell.found[1] + tell.check[1];
  const site = sites[tell.site].toLowerCase();
  if (tell.status === "faded") return "Do not act on this: it stopped working in later matches.";
  if (tell.status === "new") return `Watch for it, but do not rotate on it yet: too few later rounds.`;
  const miss = n - k;
  const count = `${laterOnly ? " later" : ""} rounds`;
  return `Lean ${site.replace(" site", "")} when you see it. ${miss ? `It was wrong in ${miss} of ${n}${count}, so keep one player home.` : `It has not been wrong yet in ${n}${count}, but keep one player home.`}`;
}
