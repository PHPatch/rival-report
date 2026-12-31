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

/** How far one sighting moves the final read, in percentage points toward the leading site. */
export function push(model, prior, seen, feature) {
  const all = read(model, prior, seen);
  const s = best(all);
  const without = read(model, prior, seen.filter((f) => f !== feature));
  return { site: s, points: Math.round((all[s] - without[s]) * 100) };
}

/** Pick the strongest unseen abilities at a spot, keeping any sheet habits visible. */
export function liveOptions(model, prior, seen, zone, pinned = [], showAll = false, limit = 8) {
  const alreadySeen = new Set(seen);
  const baseline = read(model, prior, seen);
  const ranked = Object.keys(model.weights)
    .filter((feature) => feature.endsWith("@" + zone) && !alreadySeen.has(feature))
    .map((feature) => {
      const withFeature = read(model, prior, [...seen, feature]);
      const impact = Math.max(...baseline.map((probability, site) => Math.abs(probability - withFeature[site])));
      return { feature, impact };
    })
    .sort((a, b) => b.impact - a.impact || a.feature.localeCompare(b.feature));
  const pinnedFeatures = new Set(pinned);
  const features = showAll
    ? ranked.map(({ feature }) => feature)
    : ranked.filter(({ feature }, index) => index < limit || pinnedFeatures.has(feature)).map(({ feature }) => feature);
  return { features, hasMore: features.length < ranked.length };
}

export const pct = (k, n) => (n ? Math.round((100 * k) / n) : 0);
export const title = (slug) =>
  slug === "fight" ? "First fight" : slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
export const usualRateLabel = (rate, period) => `Usually ${Math.round(rate * 100)}% in ${period}`;

export function calibrationSummary(bins, minRounds = 20) {
  const measured = bins.filter(([, rounds]) => rounds >= minRounds && rounds > 0);
  const overconfident = measured
    .map(([, rounds, right, confidence]) => 100 * (confidence - right) / rounds)
    .filter((gap) => gap > 0);
  if (!measured.length) return `Counted: No ranges had at least ${minRounds} rounds to check calibration.`;
  const largest = overconfident.length ? Math.max(...overconfident) : 0;
  const gap = Math.round(largest * 10) / 10;
  const displayGap = Number.isInteger(gap) ? gap : gap.toFixed(1);
  return `Counted: It was too sure in ${overconfident.length} of ${measured.length} ranges with at least ${minRounds} rounds. Calculated: the largest gap was ${displayGap} percentage points.`;
}

export function finalTestSummary(test) {
  if (!test || !Number.isFinite(test.rounds) || test.rounds <= 0) return "";
  const habits = test.habits ?? 0;
  const habitWord = habits === 1 ? "habit" : "habits";
  return `Counted: ${habits} ${habitWord} from the Habit sheet; the predicted site was hit in ${test.right} of ${test.rounds} held-back rounds. Calculated: ${pct(test.right, test.rounds)}% right, compared with each team's usual site rate of ${pct(test.expected ?? 0, test.rounds)}%. The held-back matches were not used to choose the habits.`;
}

const SHEET_MIN_ROUNDS = 5;

export const sheetSampleLabel = (tell) => tell.check[1] < SHEET_MIN_ROUNDS ? "Small sample" : "";

function monthsEarlier(date, months) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsedDate = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== date) return null;
  const [year, month, day] = date.split("-").map(Number);
  const dateMonth = year * 12 + month - 1 - months;
  const targetYear = Math.floor(dateMonth / 12);
  const targetMonth = dateMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const result = `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
  const parsed = new Date(`${result}T00:00:00Z`);
  return Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== result ? null : result;
}

export function sheetIsOld(team, newestDate) {
  const cutoff = monthsEarlier(newestDate, 9);
  return Boolean(cutoff && team?.to && team.to < cutoff);
}

/** Cautious improvement over the team's usual site share in later matches. */
export function sheetScore(tell) {
  const [right, rounds] = tell.check;
  const base = tell.base_check ?? 0;
  return (right + 4 * base) / (rounds + 4) - base;
}

/** The three held habits with the strongest cautious later-match record. */
export function sheet(team, zones = []) {
  const eligible = (team?.tells ?? [])
    .filter((tell) => {
      const [right, rounds] = tell.check;
      const base = tell.base_check ?? 0;
      return tell.status === "held" && rounds > 0 && right / rounds >= 0.5 && right / rounds - base >= 0.15;
    })
    .sort((a, b) => Number(b.check[1] >= SHEET_MIN_ROUNDS) - Number(a.check[1] >= SHEET_MIN_ROUNDS)
      || sheetScore(b) - sheetScore(a) || b.check[1] - a.check[1]);
  const seen = new Set();
  return eligible.filter((tell) => {
    const spot = zones[tell.zone]?.name;
    const key = JSON.stringify([tell.ability, tell.site, spot ? cleanSpotName(spot) : `zone:${tell.zone}`]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 3);
}

export function startHere(maps) {
  return maps.flatMap((map) => map.teams.flatMap((team) => {
    const habits = sheet(team, map.zones);
    return habits.length ? [{
      map,
      teamId: team.id,
      teamName: team.name,
      habitCount: habits.length,
      firstHabit: habits[0],
    }] : [];
  })).sort((a, b) => Number(b.firstHabit.check[1] >= SHEET_MIN_ROUNDS) - Number(a.firstHabit.check[1] >= SHEET_MIN_ROUNDS)
    || Number(sheetIsHome({ name: b.teamName })) - Number(sheetIsHome({ name: a.teamName }))
    || sheetScore(b.firstHabit) - sheetScore(a.firstHabit)
    || b.firstHabit.check[1] - a.firstHabit.check[1]);
}

export function sheetExpectation(tell, sites) {
  const expectation = `Counted: ${sites[tell.site]} in ${tell.check[0]} of ${tell.check[1]} later rounds. Calculated: ${usualRateLabel(tell.base_check ?? 0, "later matches")}`;
  const sample = sheetSampleLabel(tell);
  return sample ? `${expectation}. ${sample}` : expectation;
}

export function whatIf(tell, sites, home = false) {
  const [right, rounds] = tell.check;
  const site = sites[tell.site];
  const lean = site.toLowerCase().replace(" site", "").replace(/^[abc]$/, (m) => m.toUpperCase());
  const missed = rounds - right;
  const noLaterRounds = rounds <= 0;
  const leanLabel = tell.status === "faded" ? `Past lean ${lean}`
    : tell.status === "new" ? `Unconfirmed lean ${lean}`
      : home ? "If they notice" : `Lean ${lean}`;
  return [
    {
      label: leanLabel,
      kind: "Counted",
      text: noLaterRounds
        ? "there are no later rounds to check this against."
        : home
          ? `the read would have been right in ${right} of ${rounds} later rounds.`
          : `would have been right in ${right} of ${rounds} later rounds.`,
    },
    {
      label: home ? "If you change it up" : "Play your normal defense",
      kind: "Calculated",
      text: home
        ? `we went to ${site} ${pct(tell.base_check ?? 0, 1)}% of the time anyway.`
        : `they go to ${site} ${pct(tell.base_check ?? 0, 1)}% of the time anyway.`,
    },
    {
      label: home ? "If they read it wrong" : "If the read is wrong",
      kind: "Counted",
      text: noLaterRounds
        ? "there are no later rounds to count misses in."
        : missed
        ? `${home ? "they" : "it"} missed in ${missed} of ${rounds} ${rounds === 1 ? "round" : "rounds"}, so keep one player home.`
        : `it has not missed yet, but ${rounds} ${rounds === 1 ? "round is" : "rounds is"} not many.`,
    },
  ];
}

export function sheetIntro(window) {
  const duration = Math.floor(window);
  return `Up to three habits from the first ${duration} ${duration === 1 ? "second" : "seconds"}. Each one passed a check on later matches.`;
}

export const sheetIsHome = (team) => team?.name?.startsWith("Cloud9") ?? false;
export const sheetIfLabel = (team) => sheetIsHome(team) ? "If we show:" : "If you see:";
export const sheetEmptyMessage = (team) => {
  const matches = team?.matches ?? 0;
  return sheetIsHome(team)
    ? `No clear habit found. Counted: ${matches} ${matches === 1 ? "match" : "matches"}.`
    : "No early habit passed the sheet rule. Keep your normal defense.";
};
export const sheetTitle = (team, map) => sheetIsHome(team)
  ? `Our habits on ${title(map)}: what we give away`
  : `${team.name}'s habits on ${title(map)}`;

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

/**
 * Smooth outlines around the squares where players have been, as one SVG path.
 * The squares are blurred a little, traced where the blur crosses one half, and
 * the corners are rounded. Specks smaller than `least` squares are left out.
 */
export function outline(cells, grid, level = 1, blur = 1, least = 24) {
  const w = grid + 6, at = (x, y) => y * w + x;
  let f = new Float64Array(w * w);
  for (const [x, y, l] of cells) if (l >= level) f[at(x + 3, y + 3)] = 1;
  const reach = Math.ceil(blur * 2.5), k = [];
  for (let i = -reach; i <= reach; i++) k.push(Math.exp(-(i * i) / (2 * blur * blur)));
  const all = k.reduce((a, b) => a + b, 0);
  for (const step of [1, w]) {
    const g = new Float64Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let i = -reach; i <= reach; i++) {
        const px = step === 1 ? x + i : x, py = step === 1 ? y : y + i;
        if (px >= 0 && py >= 0 && px < w && py < w) sum += f[at(px, py)] * k[i + reach];
      }
      g[at(x, y)] = sum / all;
    }
    f = g;
  }
  // Marching squares. Each crossing is keyed by its grid edge, so pieces join exactly.
  const point = new Map(), next = new Map();
  const cross = (x0, y0, x1, y1) => {
    const [a, b, c, d] = x0 < x1 || y0 < y1 ? [x0, y0, x1, y1] : [x1, y1, x0, y0];
    const key = `${a},${b},${c},${d}`;
    if (!point.has(key)) {
      const p = f[at(a, b)], q = f[at(c, d)], t = (0.5 - p) / (q - p);
      point.set(key, [a + t * (c - a), b + t * (d - b)]);
    }
    return key;
  };
  for (let y = 0; y < w - 1; y++) for (let x = 0; x < w - 1; x++) {
    const corner = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
    const on = corner.map(([a, b]) => f[at(a, b)] >= 0.5);
    const out = [], into = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (on[i] !== on[j]) (on[i] ? out : into).push(cross(...corner[i], ...corner[j]));
    }
    // Going round the square, an exit joins the entry before it, which keeps the floor on one side.
    if (out.length === 1) next.set(out[0], into[0]);
    else if (out.length === 2) {
      const order = on[0] ? [1, 0] : [0, 1];
      next.set(out[0], into[order[0]]); next.set(out[1], into[order[1]]);
    }
  }
  const loops = [];
  while (next.size) {
    const loop = [];
    let key = next.keys().next().value;
    while (next.has(key)) { loop.push(point.get(key)); const to = next.get(key); next.delete(key); key = to; }
    const area = Math.abs(loop.reduce((a, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]; return a + x * v - u * y; }, 0)) / 2;
    if (area >= least) loops.push(loop);
  }
  const n = (v) => ((v - 2.5) / grid).toFixed(4);
  return loops.map((loop) => {
    let q = loop;
    for (let i = 0; i < 2; i++) q = q.map(([x, y], j) => { const [a, b] = q[(j + 1) % q.length], [c, d] = q[(j + q.length - 1) % q.length]; return [(2 * x + a + c) / 4, (2 * y + b + d) / 4]; });
    q = q.filter((_, i) => i % 2 === 0);
    const mid = (a, b) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
    return `M${mid(q.at(-1), q[0])}${q.map((a, i) => `Q${n(a[0])} ${n(a[1])} ${mid(a, q[(i + 1) % q.length])}`).join("")}Z`;
  }).join("");
}

/** The team's own Habit sheet habits among the things seen so far this round. */
export const ownHabits = (team, seen, zones) => sheet(team, zones).filter((x) => seen.includes(`${x.ability}@${x.zone}`));
