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
export const roundWord = (n) => n === 1 ? "round" : "rounds";
/** A team name for a sentence, without the "(Jun 2026)" that tells two teams apart in the picker. */
export const shortName = (name) => name.replace(/ \([A-Z][a-z]{2} \d{4}.*$/, "");
export const possessive = (name) => name.endsWith("s") ? `${name}'` : `${name}'s`;

export function calibrationSummary(bins, minRounds = 20) {
  const measured = bins.filter(([, rounds]) => rounds >= minRounds && rounds > 0);
  const overconfident = measured
    .map(([, rounds, right, confidence]) => 100 * (confidence - right) / rounds)
    .filter((gap) => gap > 0);
  if (!measured.length) return `No ranges had at least ${minRounds} rounds to check calibration.`;
  const largest = overconfident.length ? Math.max(...overconfident) : 0;
  const gap = Math.round(largest * 10) / 10;
  const displayGap = Number.isInteger(gap) ? gap : gap.toFixed(1);
  return `It was too sure in ${overconfident.length} of ${measured.length} ranges with at least ${minRounds} rounds; the largest gap was ${displayGap} percentage points.`;
}

/** A 95% range for right out of n (Wilson), in whole percent. */
export function range(right, n) {
  const z = 1.96, p = right / n, mid = p + z * z / (2 * n), half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [mid - half, mid + half].map((v) => Math.round(100 * v / (1 + z * z / n)));
}

/** What the counts on a sheet are worth, given how such habits did on hidden matches. */
export const hiddenNote = (test) => test?.calls > 0
  ? `These counts helped choose the habits, so they run high. On hidden matches, habits picked this way were right ${pct(test.right, test.calls)}% of the time.` : "";

const usualCount = (tell) => tell.usual ? ` (${tell.usual[0]} of ${tell.usual[1]} rounds)` : "";

export function finalTestSummary(test) {
  if (!test || !Number.isFinite(test.calls) || test.calls <= 0) return "";
  return `We hid each team's newest matches, then checked the sheet: ${pct(test.right, test.calls)}% right.`;
}

export function finalTestDetails(test) {
  if (!test || !Number.isFinite(test.calls) || test.calls <= 0) return "";
  const [low, high] = range(test.right, test.calls);
  const guess = Number.isFinite(test.guess) ? ` Guessing each team's most common site would have been right ${pct(test.guess, test.calls)}% of the time.` : "";
  return `Right in ${test.right} of ${test.calls} calls, made by ${test.habits ?? 0} habits on ${test.rounds} rounds. That is a small test: the true rate is probably between ${low}% and ${high}%. The teams went to those sites ${pct(test.expected ?? 0, test.calls)}% of the time anyway.${guess}`;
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

/** The opponent with the fullest pages, habits and setups, so the first screens show what the app can do. */
export function openingSheet(maps) {
  const best = maps.flatMap((map) => (map.teams ?? []).filter((team) => !sheetIsHome(team)).map((team) => {
    const solid = sheet(team, map.zones).filter((tell) => tell.check[1] >= SHEET_MIN_ROUNDS);
    return { mapId: map.id ?? map.map, teamId: team.id, habits: solid.length, setups: team.setups ?? 0, rounds: solid.reduce((sum, tell) => sum + tell.check[1], 0) };
  })).filter((x) => x.habits).sort((a, b) => Math.min(b.habits, 2) - Math.min(a.habits, 2) || Math.min(b.setups, 2) - Math.min(a.setups, 2) || b.rounds - a.rounds)[0];
  return best ? { mapId: best.mapId, teamId: best.teamId } : null;
}

export function defaultSheetMap(maps) {
  const candidates = maps.flatMap((map) => (map.teams ?? [])
    .filter((team) => sheetIsHome(team))
    .flatMap((team) => {
      const firstHabit = sheet(team, map.zones)[0];
      return firstHabit ? [{ mapId: map.id ?? map.map, teamId: team.id, rounds: firstHabit.check[1] }] : [];
    }))
    .sort((a, b) => b.rounds - a.rounds);
  const best = candidates[0];
  return best ? { mapId: best.mapId, teamId: best.teamId } : null;
}

export function whatIf(tell, sites, home = false) {
  const [right, rounds] = tell.check;
  const site = sites[tell.site];
  const missed = rounds - right;
  const noLaterRounds = rounds <= 0;
  const sample = rounds < SHEET_MIN_ROUNDS;
  const leanLabel = tell.status === "faded" ? `Past lean ${site}`
    : tell.status === "new" ? `Unconfirmed lean ${site}`
      : `Lean ${site}`;
  if (home) return [
    {
      label: "What they can read",
      text: noLaterRounds ? "there are no later rounds to check this against." : `${site}, right in ${right} of ${rounds} later ${roundWord(rounds)}.`,
    },
    { label: "Without it", text: `we go there ${pct(tell.base_check ?? 0, 1)}% of the time${usualCount(tell)}.` },
    { label: "To break it", text: "show it, then go somewhere else at least once a half." },
  ];
  return [
    {
      label: leanLabel,
      text: noLaterRounds
        ? "no later rounds to check this against."
        : `right in ${right} of ${rounds} later ${roundWord(rounds)}.`,
    },
    {
      label: "Hold your normal defense",
      text: `they go there ${pct(tell.base_check ?? 0, 1)}% of the time anyway${usualCount(tell)}.`,
    },
    {
      label: "If you're wrong",
      text: noLaterRounds
        ? "no later rounds to count misses in."
        : missed
        ? `it missed ${missed} of ${rounds}, so keep one player home.${sample ? " Small sample." : ""}`
        : `no misses yet, but ${rounds} ${rounds === 1 ? "round is" : "rounds is"} a small sample.`,
    },
  ];
}

export function reportCardLines(tell, sites) {
  const [foundRight, foundRounds] = tell.found;
  const [laterRight, laterRounds] = tell.check;
  const rounds = foundRounds + laterRounds;
  const right = foundRight + laterRight;
  const usual = rounds
    ? ((tell.base ?? 0) * foundRounds + (tell.base_check ?? tell.base ?? 0) * laterRounds) / rounds
    : 0;
  const site = sites[tell.site].replace(/^([abc]) /, (match) => match.toUpperCase());
  return [
    `${site} in ${right} of ${rounds} rounds (${pct(right, rounds)}%). Usually ${pct(usual, 1)}% in the same matches.`,
    `Later matches: ${laterRounds ? `${laterRight} of ${laterRounds}` : "none yet"}${sheetSampleLabel(tell) ? ", small sample" : ""}`,
  ];
}

export function listHabitSummary(entry) {
  const tell = entry.firstHabit;
  const [right, rounds] = tell.check;
  const site = entry.map.sites[tell.site].replace(/^([abc]) /, (match) => match.toUpperCase());
  return `${title(entry.map.map)}, ${entry.teamName}: ${title(tell.ability)} means ${site}, ${right} of ${rounds} (usually ${pct(tell.base_check ?? 0, 1)}%)${sheetSampleLabel(tell) ? ", small sample" : ""}`;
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
    ? `No clear habit found in ${matches} ${matches === 1 ? "match" : "matches"}.`
    : "No early habit passed the sheet rule. Keep your normal defense.";
};
export const sheetTitle = (team, map) => sheetIsHome(team)
  ? `Our habits on ${title(map)}: what we give away`
  : `${possessive(shortName(team.name))} habits on ${title(map)}`;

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

const GADGET_NAMES = {
  trapwire: "Tripwire", spycam: "Camera", "cyber-cage": "Cage", turret: "Turret",
  alarmbot: "Alarmbot", nanoswarm: "Nanoswarm", trademark: "Trademark trap",
  rendezvous: "Teleport anchor", razorvine: "Razorvine", shear: "Wall",
  "sonic-sensor": "Sound sensor",
};

export const gadgetName = (ability) => GADGET_NAMES[ability] ?? title(ability);
export const setupSpotName = (name) => name.replace(/ \(\d+\)$/, "");

export function setupHeat(heat, agent = "", ability = "", recent = false) {
  let rows;
  if (agent && ability) {
    const agentIndex = heat.agents.indexOf(agent), abilityIndex = heat.abilities.indexOf(ability);
    rows = heat.rows.filter(([a, b]) => a === agentIndex && b === abilityIndex)
      .map(([, , x, y, all, lastFive]) => [x, y, all, lastFive]);
  } else if (agent) {
    rows = heat.agent_rows[heat.agents.indexOf(agent)] ?? [];
  } else if (ability) {
    rows = heat.ability_rows[heat.abilities.indexOf(ability)] ?? [];
  } else {
    rows = heat.all_rows ?? [];
  }
  const cells = new Map();
  for (const [x, y, all, lastFive] of rows) {
    const count = recent ? lastFive : all;
    if (!count) continue;
    const key = `${x},${y}`;
    cells.set(key, (cells.get(key) ?? 0) + count);
  }
  return [...cells].map(([key, count]) => {
    const [x, y] = key.split(",").map(Number);
    return { x, y, count };
  }).sort((a, b) => b.count - a.count || a.y - b.y || a.x - b.x);
}

export function setupAbilities(heat, agent = "") {
  const agentIndex = agent ? heat.agents.indexOf(agent) : -1;
  return [...new Set(heat.rows
    .filter(([a, , , , count, lastFive]) => (!agent || a === agentIndex) && (count || lastFive))
    .map(([, ability]) => heat.abilities[ability]))].sort();
}

/** The setups test in plain words. A check is one setup in one hidden round. */
export function setupsTestDetails(t) {
  const n = (x) => x.toLocaleString("en-US");
  return `Same test: we picked setups from each team's older matches, then checked them in the hidden newest ones. They came back in ${n(t.repeated)} of ${n(t.checks)} checks (${pct(t.repeated, t.checks)}%), across ${n(t.rounds)} rounds. Other teams use the same spots ${pct(t.expected, t.checks)}% of the time.`;
}
export const setupsTestValue = (t) => {
  const n = (x) => x.toLocaleString("en-US");
  return `Plain counting picks setups about as well: as many per page came back in ${n(t.frequent_repeated)} of ${n(t.frequent_checks)} checks (${pct(t.frequent_repeated, t.frequent_checks)}%). What the test adds is when to trust them. Where a team passed it, their most frequent setup came back ${pct(t.passed_top_repeated, t.passed_top_checks)}% of the time. Where nothing passed, ${pct(t.failed_top_repeated, t.failed_top_checks)}%.`;
};
export const setupsTestLimit = (t) => `A check only counts when the team played that agent. For ${t.gone} of ${t.setups} setups the agent never came back. Counting every hidden round, setups came back in ${t.repeated.toLocaleString("en-US")} of ${t.all_checks.toLocaleString("en-US")} (${pct(t.repeated, t.all_checks)}%).`;
export const setupsNote = (t) => t?.checks > 0
  ? `These counts helped pick the setups, so they run high. On hidden matches, setups picked this way came back ${pct(t.repeated, t.checks)}% of the time.` : "";

export function setupStats(setup) {
  const count = setup.found[0] + setup.check[0];
  const rounds = setup.found[1] + setup.check[1];
  return {
    count, rounds, percent: pct(count, rounds),
    laterCount: setup.check[0], laterRounds: setup.check[1],
    otherPercent: pct(setup.other[0], setup.other[1]),
  };
}

export function setupCoverSummary(cover, sites, home = false) {
  const values = sites.map((site) => ({ site, value: Math.round((cover[site] ?? 0) * 100) }));
  const sorted = [...values].sort((a, b) => a.value - b.value);
  const least = sorted[0];
  if (!values.some((item) => item.value)) return home ? "We have no recorded site coverage yet." : "They have no recorded site coverage yet.";
  if (!least || values.length < 2 || sorted[1].value - least.value <= 5) {
    return home ? "We cover the sites about evenly." : "They cover the sites about evenly.";
  }
  return `${home ? "We" : "They"} place least near ${least.site}: ${least.value}% of rounds.`;
}

/** Teams worth opening: the agent was played last time, then the widest gap over other teams. */
export function setupTeams(teams) {
  const fresh = (team) => team.setups.filter((setup) => (team.last_match?.defense ?? []).includes(setup.agent));
  return teams.filter((team) => fresh(team).length)
    .sort((a, b) => Math.max(...fresh(b).map((s) => s.gap)) - Math.max(...fresh(a).map((s) => s.gap)));
}

export const setupTitle = (team, map) => sheetIsHome(team)
  ? `Our setups on ${title(map)}: what rivals can prepare for`
  : `Where ${shortName(team.name)} sets up on ${title(map)}`;

function displayDate(date) {
  if (!date) return "date unknown";
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.valueOf()) ? date
    : parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function setupAgentCheck(team, ability, abilities, context = "habit") {
  const mapped = abilities[ability];
  if (!mapped?.length && context !== "setup") return "";
  const names = mapped?.length ? mapped : [ability];
  const snapshot = team.last_match ?? {};
  const played = new Set(Array.isArray(snapshot) ? snapshot
    : Array.isArray(snapshot.agents) ? snapshot.agents
      : Object.values(snapshot).flat().filter((agent) => typeof agent === "string"));
  const matches = names.filter((agent) => played.has(agent));
  const shown = (matches.length ? matches : names).map(title).join(" or ");
  const home = sheetIsHome(team);
  const subject = home ? "We" : "They";
  const possessiveWord = home ? "our" : "their";
  const date = displayDate(team.last_match_date ?? team.to);
  if (matches.length) return `${subject} played ${shown} in ${possessiveWord} last match here (${date}).`;
  if (context === "setup") return `${subject} did not play ${shown} in ${possessiveWord} last match here (${date}). It may not come back.`;
  return `${subject} did not play ${shown} in ${possessiveWord} last match here (${date}), so this may not come up.`;
}

export function busiestSetupSpots(cells, spots, grid, limit = 5) {
  return cells.slice(0, limit).map((cell) => {
    const x = (cell.x + 0.5) / grid, y = (cell.y + 0.5) / grid;
    const nearest = spots.reduce((best, spot) => {
      const distance = Math.hypot(x - spot.at[0], y - spot.at[1]);
      return !best || distance < best.distance ? { spot, distance } : best;
    }, null);
    return { name: setupSpotName(nearest.spot.name), count: cell.count };
  });
}
