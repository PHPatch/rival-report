import {
  read, best, push, pct, title, sheet, whatIf, ownHabits, startHere, reportCardLines, listHabitSummary,
  sheetIsHome, sheetIntro, sheetIfLabel, sheetEmptyMessage,
  sheetTitle, sheetSpotLabel, sheetMarkerPositions, sheetIsOld, outline,
  possessive, shortName, calibrationSummary, finalTestSummary, finalTestDetails, hiddenNote, openingSheet, defaultSheetMap, liveOptions,
  setupHeat, setupAbilities, setupStats, setupCoverSummary, setupTitle, setupTeams, setupsTestDetails, setupsTestLimit, setupsTestValue, setupsNote, setupAgentCheck, gadgetName, setupSpotName, busiestSetupSpots,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const main = $("#main"), mapSel = $("#map"), teamSel = $("#team");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const state = { base: "data", index: null, map: null, team: null, open: 0, seen: [], zone: null, drill: null, showAllStart: false, showAllFeatures: false, mapScanFailed: false, setupAgent: "", setupAbility: "", setupRecent: false };
let ticker = 0;
const loadedMaps = new Map(), mapLoads = new Map();
const loadedSetupsMaps = new Map(), setupMapLoads = new Map();
let mapScanStarted = false, mapScanReady = false;

const colour = (s) => (s === 0 ? "var(--s0)" : state.map.sites.length === 3 && s === 1 ? "var(--mid)" : "var(--s1)");
const word = (s) => esc(state.map.sites[s]);
const inline = (s) => word(s).toLowerCase().replace(/^([abc]) /, (m) => m.toUpperCase());
const who = (ability) => (state.map.abilities[ability] || []).map(title).join(" or ");
const spot = (z) => state.map.zones[z].name.replace(/ \(\d+\)$/, "");
const num = (n) => n.toLocaleString("en-US");
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const evidenceNote = `<p class="quiet evidence-note">Every count comes from real rounds, and percentages are worked out from those counts. The data does not show why a team did something, or where players stood between events.</p>`;
const whatIfBox = (tell, home = false) => `<section class="what-if" aria-label="${home ? "What rivals learn" : "Your options"}"><h3>${home ? "What rivals learn" : "Your options"}</h3>${whatIf(tell, state.map.sites, home)
  .map((row) => `<p><b>${esc(row.label)}:</b> ${esc(row.text)}</p>`).join("")}</section>`;
const showMapLoadError = (mapId) => {
  main.querySelector(".load-error")?.remove();
  const message = document.createElement("p");
  message.className = "load-error";
  message.setAttribute("role", "alert");
  message.textContent = `Could not load ${title(mapId)} map data. Check that its JSON file is present and valid, then try again.`;
  main.prepend(message);
};

async function load(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(path);
  return r.json();
}

function loadMap(id) {
  if (loadedMaps.has(id)) return Promise.resolve(loadedMaps.get(id));
  if (!mapLoads.has(id)) {
    const request = load(`${state.base}/${id}.json`).then((map) => {
      loadedMaps.set(id, map);
      return map;
    }).catch((err) => {
      mapLoads.delete(id);
      throw err;
    });
    mapLoads.set(id, request);
  }
  return mapLoads.get(id);
}

function loadSetupsMap(id) {
  if (loadedSetupsMaps.has(id)) return Promise.resolve(loadedSetupsMaps.get(id));
  if (!setupMapLoads.has(id)) {
    const request = load(`${state.base}/setups-${id}.json`).then((map) => {
      loadedSetupsMaps.set(id, map);
      return map;
    }).catch((err) => {
      setupMapLoads.delete(id);
      throw err;
    });
    setupMapLoads.set(id, request);
  }
  return setupMapLoads.get(id);
}

async function scanMaps(initialId) {
  if (mapScanStarted) return;
  mapScanStarted = true;
  const otherIds = state.index.maps.map((item) => item.id).filter((id) => id !== initialId);
  const results = await Promise.allSettled(otherIds.map(loadMap));
  state.mapScanFailed = results.some((result) => result.status === "rejected");
  mapScanReady = true;
  if (page() === "sheet") draw();
}

/* ---------- board ---------- */
function board(inside = "", note = "", interactive = false, siteLabelsOnTop = false, above = "") {
  const m = state.map, s = 1 / m.grid;
  m.floor ??= [outline(m.sketch, m.grid), outline(m.sketch, m.grid, 3, 1.4, 40)];
  const floor = `<path d="${m.floor[0]}" fill="var(--floor)" fill-rule="evenodd" stroke="var(--wall)" stroke-width=".0045" stroke-linejoin="round"/><path d="${m.floor[1]}" fill="var(--busy)" fill-rule="evenodd"/>`;
  const sites = m.site_at.map(([x, y], i) => {
    const w = 0.145;
    const cx = Math.min(1 - w / 2, Math.max(w / 2, x));
    return `<rect x="${x - 0.03}" y="${y - 0.03}" width=".06" height=".06" rx=".008" fill="none" stroke="${colour(i)}" stroke-width=".006"/>
      <rect x="${cx - w / 2}" y="${y - 0.082}" width="${w}" height=".042" rx=".008" fill="${colour(i)}"/>
      <text x="${cx}" y="${y - 0.052}" font-size=".026" font-weight="600" text-anchor="middle" style="fill:#fff">${word(i)}</text>`;
  }).join("");
  const [sx, sy] = m.start_at;
  const ys = m.sketch.map((q) => q[1] * s), top = Math.min(...ys, ...m.site_at.map((q) => q[1] - 0.06)) - 0.03, tall = Math.max(...ys, sy + 0.03) + 0.05 - top;
  const topSites = siteLabelsOnTop ? sites.replaceAll("<rect", `<rect pointer-events="none"`).replaceAll("<text", `<text pointer-events="none"`) : sites;
  const contents = interactive ? inside + sites.replaceAll("<rect", `<rect pointer-events="none"`).replaceAll("<text", `<text pointer-events="none"`)
    : siteLabelsOnTop ? inside + topSites : sites + inside;
  return `<div class="board"><svg viewBox="0 ${top} 1 ${tall}" role="${interactive ? "group" : "img"}" aria-label="Sketch of ${esc(m.map)} from the attackers' side">
    ${floor}<text x="${sx}" y="${sy + 0.05}" font-size=".026" font-weight="600" text-anchor="middle" style="paint-order:stroke;stroke:#fff;stroke-width:.012px;stroke-linejoin:round">Attackers start</text>
    ${contents}${above}</svg><p>${note}</p></div>`;
}

const splitBar = (p) => `<div class="split" role="img" aria-label="${p.map((v, i) => `${word(i)} ${Math.round(v * 100)}%`).join(", ")}">${p
  .map((v, i) => `<div style="flex:${Math.max(v, 0.001)} 1 0;background:${colour(i)};${v < 0.04 ? "padding:0" : ""}">${v >= 0.16 ? `${word(i)} ${Math.round(v * 100)}%` : v >= 0.06 ? `${word(i).split(" ")[0]} ${Math.round(v * 100)}%` : ""}</div>`).join("")}</div>`;

/* ---------- report ---------- */
const STATUS = { held: "Held up later", faded: "Faded", new: "Not checked yet" };

function report() {
  const m = state.map, t = state.team;
  if (!t) return none();
  const live = t.tells.filter((x) => x.status === "held").length;
  const tell = t.tells[state.open];
  const dots = tell ? `<g>${zoneRing(tell.zone)}${tell.dots.map(([x, y, s]) => `<circle cx="${x}" cy="${y}" r=".0095" fill="${colour(s)}" stroke="#fff" stroke-width=".003"/>`).join("")}</g>` : "";
  const note = tell ? (tell.dots.length ? "The ring is the spot. The dots are the latest rounds, colored by the site they went on to hit." : "The ring is the spot.") : "Drawn only from where players have been.";
  const sum = t.split.reduce((a, b) => a + b, 0);
  const head = !t.tells.length ? `No clear early habits for ${esc(shortName(t.name))} on ${title(m.map)}`
    : `${esc(possessive(shortName(t.name)))} early habits on ${title(m.map)}`;
  main.innerHTML = `<h2>${head}</h2>
    <p class="lead">${t.tells.length ? `${t.tells.length} early ${t.tells.length === 1 ? "habit" : "habits"} found; ${live} held up in later matches, across ${t.rounds} attack rounds and ${t.matches} matches.` : `No early habit was strong enough to include.`}
    ${day(t.from)} to ${day(t.to)}.</p>
    <div class="two">${board(dots, note)}<section>
      <h3>${sheetIsHome(t) ? "Where we plant" : "Sites they hit"}, across all rounds</h3>${splitBar(t.split.map((v) => v / sum))}
      ${t.tells.length ? `<h3>What to look for</h3>` : `<p>With this many rounds, nothing they do early points to one site clearly enough. That is a real answer: hold your default.</p>`}
      ${t.tells.map((x, i) => card(x, i, t)).join("")}</section></div>${evidenceNote}`;
  main.querySelectorAll(".tell").forEach((b) => b.addEventListener("click", () => {
    const i = +b.dataset.i;
    state.open = state.open === i ? -1 : i;
    const y = scrollY;
    report();
    scrollTo(0, y);
    main.querySelector(`.tell[data-i="${i}"]`)?.focus({ preventScroll: true });
  }));
}

function startHereSection(entries) {
  const visible = state.showAllStart ? entries : entries.slice(0, 8);
  const links = visible.map((entry) => {
    const summary = listHabitSummary(entry);
    return `<li><a class="start-link" href="#sheet" data-map="${esc(entry.map.map)}" data-team="${esc(entry.teamId)}">${esc(summary)}</a></li>`;
  }).join("");
  return `<section class="start-here"><h3>Habits that held up, by team and map</h3>
    ${mapScanReady ? entries.length ? `<ol class="start-list">${links}</ol>` : `<p class="quiet">No clear habits found across the available maps.</p>`
      : `<p class="quiet">Looking through the other maps...</p>${entries.length ? `<ol class="start-list">${links}</ol>` : ""}`}
    ${state.mapScanFailed ? `<p class="quiet" role="alert">Some other map files could not be loaded; this cross-map list may be incomplete.</p>` : ""}
    ${mapScanReady && entries.length > 8 && !state.showAllStart ? `<button class="act" id="show-all-start" type="button">Show all ${num(entries.length)}</button>` : ""}
  </section>`;
}

function tellSheet() {
  const t = state.team;
  if (!t) return none();
  const tells = sheet(t, state.map.zones);
  const entries = startHere([...loadedMaps.values()]);
  const home = sheetIsHome(t);
  const sum = t.split.reduce((a, b) => a + b, 0);
  const markers = sheetMarkerPositions(tells, state.map.zones).map((mark, i) => {
    const name = sheetSpotLabel(tells[i], tells, state.map.zones, i);
    return `<g aria-label="Habit ${mark.number}, ${esc(name)}"><circle cx="${mark.x}" cy="${mark.y}" r=".025" fill="${colour(tells[i].site)}" stroke="#fff" stroke-width=".004"/>
      <text x="${mark.x}" y="${mark.y + 0.008}" font-size=".025" font-weight="700" text-anchor="middle" style="fill:#fff">${mark.number}</text></g>`;
  }).join("");
  main.innerHTML = `<div class="sheet-heading"><h2 tabindex="-1">${esc(sheetTitle(t, state.map.map))}</h2>${home ? "" : `<button class="act see-home" id="see-home" type="button">See what Cloud9 gives away</button>`}<button class="act print-button" id="print" type="button">Print</button></div>
    ${sheetIsOld(t, state.index.to) ? `<p class="quiet old-data">Old data: last match ${day(t.to)}.</p>` : ""}
    <dl class="sheet-meta">
      <div><dt>Team</dt><dd>${esc(t.name)}</dd></div>
      <div><dt>Map</dt><dd>${esc(title(state.map.map))}</dd></div>
      <div><dt>Dates</dt><dd>${day(t.from)}–${day(t.to)}</dd></div>
      <div><dt>Matches</dt><dd>${num(t.matches)}</dd></div>
    </dl>
    ${tells.length ? `<p class="lead">${esc(sheetIntro(state.index.window))} ${esc(hiddenNote(state.index.proof.final_test))}</p>` : ""}
    ${tells.length ? `<div class="two">${board(markers, "The numbers show where each habit happens.")}<ol class="sheet">${tells.map((x, i) => `<li>
      <div>
        <span><b>${i + 1}. ${sheetIfLabel(t)}</b> ${esc(title(x.ability))}${who(x.ability) ? ` (${esc(who(x.ability))})` : ""} in the ${esc(sheetSpotLabel(x, tells, state.map.zones, i))}.</span>
        <span class="agent-check">${esc(setupAgentCheck(t, x.ability, state.map.abilities))}</span>
        ${whatIfBox(x, home)}
      </div>
    </li>`).join("")}</ol></div>` : `<p class="sheet-empty">${esc(sheetEmptyMessage(t))}</p>
      <div class="two">${board("", "Drawn only from where players have been.")}<section>
        <h3>${home ? "Where we plant" : "Sites they hit"}, across all rounds</h3>${splitBar(t.split.map((v) => v / sum))}
      </section></div>`}
    ${startHereSection(entries)}${evidenceNote}`;
  $("#print").addEventListener("click", () => window.print());
  $("#see-home")?.addEventListener("click", async () => {
    const own = defaultSheetMap([...loadedMaps].map(([id, map]) => ({ ...map, id })));
    if (!own) return;
    await pickMap(own.mapId, own.teamId);
    draw();
    scrollTo(0, 0);
    main.querySelector("h2")?.focus({ preventScroll: true });
  });
  $("#show-all-start")?.addEventListener("click", () => { state.showAllStart = true; tellSheet(); });
  main.querySelectorAll(".start-link").forEach((link) => link.addEventListener("click", async (event) => {
    event.preventDefault();
    const mapId = link.dataset.map;
    if (state.map.map === mapId) pickTeam(link.dataset.team);
    else await pickMap(mapId, link.dataset.team);
    draw();
    scrollTo(0, 0);
    main.querySelector("h2")?.focus({ preventScroll: true });
  }));
}

const zoneRing = (z) => { const [x, y] = state.map.zones[z].at; return `<circle cx="${x}" cy="${y}" r=".062" fill="none" stroke="var(--ink)" stroke-width=".005" stroke-dasharray=".016 .01"/>`; };

function card(x, i, team) {
  const k = x.found[0] + x.check[0], n = x.found[1] + x.check[1];
  const [summary, later] = reportCardLines(x, state.map.sites), open = state.open === i;
  return `<button class="tell" data-i="${i}" aria-expanded="${open}">
    <span class="top"><b>${esc(title(x.ability))}${who(x.ability) ? ` <span style="font-weight:400">(${esc(who(x.ability))})</span>` : ""}</b><span class="tag ${x.status}">${STATUS[x.status]}</span></span>
    <span class="where">${esc(spot(x.zone))}. ${x.kind === "team" ? "This team's own habit" : x.league[1] < 20 ? "Few other teams use it here" : "Other teams show it too"}.</span>
    <span class="agent-check">${esc(setupAgentCheck(team, x.ability, state.map.abilities))}</span>
    <span class="report-summary" style="margin-top:8px"><b style="color:${colour(x.site)}">${esc(summary)}</b></span>
    <span class="meter" style="display:block"><i style="width:${pct(k, n)}%;background:${colour(x.site)}"></i><u style="left:${Math.round(x.base * 100)}%"></u></span>
    <span class="facts">${esc(later)}</span>
  </button>${open ? `<div class="more">${whatIfBox(x, sheetIsHome(team))}${x.evidence.length ? `<h3>Latest rounds to watch</h3><div class="scroll" tabindex="0" role="region" aria-label="Latest habit rounds"><table><thead><tr><th>Date</th><th>Against</th><th>Round</th><th>Seen at</th><th>Planted</th></tr></thead><tbody>
    ${x.evidence.map((r) => `<tr><td>${day(r[0])}</td><td>${esc(r[1])}</td><td>${r[2]}</td><td>${r[3]} s</td><td style="color:${colour(r[4])};font-weight:600">${word(r[4])}</td></tr>`).join("")}</tbody></table></div>` : ""}</div>` : ""}`;
}

/* ---------- setups ---------- */
function setupCard(setup, i, team) {
  const stats = setupStats(setup), agent = title(setup.agent);
  const home = sheetIsHome(team);
  const subject = home ? "We" : "They";
  const play = home ? "we" : "they";
  return `<article class="tell setup-card">
    <h3>${i + 1}. ${esc(gadgetName(setup.ability))} (${esc(agent)}) in the ${esc(setupSpotName(setup.spot))}</h3>
    <p>${subject} set this in ${num(stats.count)} of ${num(stats.rounds)} rounds when ${play} play ${esc(agent)} (${stats.percent}%). Other teams do this in ${stats.otherPercent}%.</p>
    <p>Later matches: ${num(stats.laterCount)} of ${num(stats.laterRounds)}.</p>
    <p>${esc(setupAgentCheck(team, setup.agent, state.map.abilities, "setup"))}</p>
    <p>${home ? "Move it at least once a half." : "Before you go there: clear it first, or go where they place less."}</p>
  </article>`;
}

/** Counts only: nothing here passed the check on later matches. */
const frequentCard = (setup, i, team) => {
  const home = sheetIsHome(team), agent = title(setup.agent), [count, rounds] = setup.count;
  return `<article class="tell setup-card unproven">
    <h3>${i + 1}. ${esc(gadgetName(setup.ability))} (${esc(agent)}) in the ${esc(setupSpotName(setup.spot))}</h3>
    <p>${num(count)} of ${num(rounds)} rounds when ${home ? "we" : "they"} play ${esc(agent)} (${pct(count, rounds)}%). Other teams do this in ${pct(...setup.other)}%.</p>
  </article>`;
};

function setups() {
  const id = state.map.map, data = loadedSetupsMaps.get(id);
  if (!data) {
    main.innerHTML = `<h2>Setups</h2><p class="quiet">Loading setups for ${esc(title(id))}…</p>`;
    loadSetupsMap(id).then(() => {
      if (page() === "setups" && state.map.map === id) setups();
    }).catch(() => {
      if (page() === "setups" && state.map.map === id) {
        main.innerHTML = `<h2>Setups</h2><p class="load-error" role="alert">Setups could not be loaded for this map.</p>`;
      }
    });
    return;
  }
  const team = data.teams.find((item) => item.id === state.team?.id);
  if (!team) {
    main.innerHTML = `<h2>Setups</h2><p>No team has enough defense rounds on this map.</p>`;
    return;
  }
  const agents = team.heat.agents.filter((agent) => setupAbilities(team.heat, agent).length);
  const others = setupTeams(data.teams).filter((item) => item.id !== team.id).slice(0, 6);
  if (state.setupAgent && !agents.includes(state.setupAgent)) state.setupAgent = "";
  const abilities = setupAbilities(team.heat, state.setupAgent);
  if (state.setupAbility && !abilities.includes(state.setupAbility)) state.setupAbility = "";
  const cards = team.setups.filter((setup) => (!state.setupAgent || setup.agent === state.setupAgent)
    && (!state.setupAbility || setup.ability === state.setupAbility)).slice(0, 3);
  const frequent = team.setups.length ? [] : (team.frequent ?? []).filter((setup) => (!state.setupAgent || setup.agent === state.setupAgent)
    && (!state.setupAbility || setup.ability === state.setupAbility));
  const cells = setupHeat(team.heat, state.setupAgent, state.setupAbility, state.setupRecent);
  const max = cells[0]?.count ?? 0, min = cells.at(-1)?.count ?? 0;
  const heat = cells.map(({ x, y, count }) => {
    const opacity = max === min ? 0.9 : 0.3 + 0.65 * (count - min) / (max - min);
    const size = 1 / team.heat.grid;
    return `<rect class="heat-cell" x="${x * size}" y="${y * size}" width="${size}" height="${size}" fill="#1f5fbf" fill-opacity="${opacity.toFixed(2)}" data-count="${count}"/>`;
  }).join("");
  const markers = (cards.length ? cards : frequent).map((setup, i) => {
    const spot = data.spots.find((item) => item.name === setup.spot);
    if (!spot) return "";
    const [x, y] = spot.at;
    return `<g class="setup-marker" aria-hidden="true"><circle cx="${x}" cy="${y}" r=".024" fill="var(--ink)" stroke="#fff" stroke-width=".005"/><text x="${x}" y="${y + 0.008}" font-size=".022" font-weight="700" text-anchor="middle" style="fill:#fff">${i + 1}</text></g>`;
  }).join("");
  const busy = busiestSetupSpots(cells, data.spots, team.heat.grid);
  const heatCount = (n) => `${num(n)} ${n === 1 ? "round" : "rounds"}`;
  const cover = state.map.sites.map((site, i) => {
    const value = team.cover[site] ?? 0;
    return `<div class="site-cover"><span>${esc(site)}</span><div class="meter" role="img" aria-label="${esc(site)} ${Math.round(value * 100)}%"><i style="width:${Math.round(value * 100)}%;background:${colour(i)}"></i></div><b>${Math.round(value * 100)}%</b></div>`;
  }).join("");
  const note = `<span>Hover or tap a square for its count.</span><span id="setup-square-count" class="square-count" aria-live="polite" aria-atomic="true"></span><br><span class="quiet">Positions are where the player stood when placing the gadget.</span>`;
  main.innerHTML = `<div class="sheet-heading"><h2 tabindex="-1">${esc(setupTitle(team, id))}</h2><button class="act print-button" id="print-setups" type="button">Print</button></div>
    <p class="lead">Tripwires, turrets and other placed gadgets, set before the round starts. From ${num(team.defense_rounds)} defense rounds in ${num(team.defense_matches)} matches.</p>
    <p class="quiet setup-dates">${day(team.from)}–${day(team.to)}.</p>
    <div class="setup-filters">
      <label>Agent <select id="setup-agent"><option value="">All</option>${agents.map((agent) => `<option value="${esc(agent)}"${agent === state.setupAgent ? " selected" : ""}>${esc(title(agent))}</option>`).join("")}</select></label>
      <label>Gadget <select id="setup-ability"><option value="">All</option>${abilities.map((ability) => `<option value="${esc(ability)}"${ability === state.setupAbility ? " selected" : ""}>${esc(gadgetName(ability))}</option>`).join("")}</select></label>
      <label>Matches <select id="setup-matches"><option value="all"${state.setupRecent ? "" : " selected"}>All</option><option value="recent"${state.setupRecent ? " selected" : ""}>Last 5</option></select></label>
    </div>
    <div class="two setups">${board(heat, note, false, true, markers)}<section class="setup-details">
      <div class="setup-legend" aria-label="Heatmap scale"><span>Fewer</span><i></i><span>More</span>${cells.length ? `<b>${heatCount(min)} to ${heatCount(max)}</b>` : `<b>No placements for these filters.</b>`}</div>
      ${busy.length ? `<p class="sr-only">Busiest squares: ${busy.map((spot) => `${esc(spot.name)}, ${heatCount(spot.count)}`).join("; ")}.</p>` : ""}
      ${cards.length ? `<h3>${sheetIsHome(team) ? "Setups to change" : "Setups to prepare for"}</h3><p class="quiet">${esc(setupsNote(state.index.proof.setups_test))}</p>${cards.map((setup, i) => setupCard(setup, i, team)).join("")}`
        : `<p class="sheet-empty">${team.setups.length ? "No setup matches these filters." : "No setup came back often enough to plan around."}</p>`}
      ${frequent.length ? `<h3>Most frequent, not proven</h3><p class="quiet">None of these passed the check on later matches, so treat them as something to watch for.</p>${frequent.map((setup, i) => frequentCard(setup, i, team)).join("")}` : ""}
      ${others.length ? `<h3>${team.setups.length ? "Other teams" : "Teams"} with setups that came back on ${esc(title(id))}</h3><div class="chips setup-teams">${others.map((item) => `<button type="button" data-team="${esc(item.id)}">${esc(item.name)}</button>`).join("")}</div>` : ""}
      <h3>Gadgets near each site</h3><div class="site-covers">${cover}</div><p class="quiet setup-cover">${esc(setupCoverSummary(team.cover, state.map.sites, sheetIsHome(team)))}</p>
    </section></div>${evidenceNote}`;
  main.querySelectorAll(".setup-teams button").forEach((button) => button.addEventListener("click", () => {
    pickTeam(button.dataset.team);
    draw();
    scrollTo(0, 0);
    main.querySelector("h2")?.focus({ preventScroll: true });
  }));
  $("#print-setups").addEventListener("click", () => window.print());
  $("#setup-agent").addEventListener("change", (event) => {
    state.setupAgent = event.target.value;
    state.setupAbility = "";
    setups();
    $("#setup-agent").focus();
  });
  $("#setup-ability").addEventListener("change", (event) => {
    state.setupAbility = event.target.value;
    setups();
    $("#setup-ability").focus();
  });
  $("#setup-matches").addEventListener("change", (event) => {
    state.setupRecent = event.target.value === "recent";
    setups();
    $("#setup-matches").focus();
  });
  main.querySelectorAll(".heat-cell").forEach((cell) => {
    const announce = () => { $("#setup-square-count").textContent = ` ${heatCount(+cell.dataset.count)} here.`; };
    cell.addEventListener("pointerenter", announce);
    cell.addEventListener("click", announce);
  });
}

/* ---------- live read ---------- */
function live() {
  const m = state.map, t = state.team;
  if (!t) return none();
  const p = read(m.model, t.prior, state.seen);
  const s = best(p), z = state.zone;
  const at = (i) => Object.keys(m.model.weights).filter((f) => f.endsWith("@" + i));
  const pinned = sheet(t, m.zones).map((habit) => `${habit.ability}@${habit.zone}`);
  const choices = z === null ? null : liveOptions(m.model, t.prior, state.seen, z, pinned, state.showAllFeatures);
  const dots = m.zones.map((q, i) => {
    const on = state.seen.some((f) => f.endsWith("@" + i));
    return at(i).length ? `<g class="zone" data-z="${i}" tabindex="0" role="button" aria-pressed="${i === z}" aria-label="${esc(q.name)}"><circle cx="${q.at[0]}" cy="${q.at[1]}" r=".034" fill="${on ? "var(--ink)" : "#fff"}" fill-opacity="${on ? 1 : 0.85}" stroke="${i === z ? "var(--ink)" : "#7d8a97"}" stroke-width="${i === z ? 0.008 : 0.004}"/></g>` : "";
  }).join("");
  main.innerHTML = `<h2>${state.seen.length ? `${Math.round(p[s] * 100)}% ${inline(s)}` : "What have you seen so far?"}</h2>
    <p class="lead">Tap a spot on the board, then choose an ability ${esc(shortName(t.name))} used there in the first ${state.index.window} seconds.</p>
    <p class="quiet">For match prep and review. Not for use during a match.</p>
    <div class="two">${board(dots, "Every circle is a spot attackers use early.", true)}<section><h3>Site shares</h3>${splitBar(p)}
      <p class="quiet">The read starts with the sites this team usually hits, moved toward the map's average when we have few rounds. Each sighting updates the odds.</p>
      ${z === null ? "" : `<h3 id="live-abilities-title">Choose an ability used in the ${esc(spot(z))}</h3><div class="chips" id="live-abilities" aria-labelledby="live-abilities-title">${choices.features.map((f) => `<button type="button" data-f="${esc(f)}">${esc(title(f.split("@")[0]))}</button>`).join("") || `<span class="quiet">Everything here is already added.</span>`}${choices.hasMore ? `<button type="button" id="show-all" aria-controls="live-abilities">Show all</button>` : ""}</div>`}
      ${ownHabits(t, state.seen, m.zones).map((x) => `<p class="own"><b>Their habit sheet:</b> When ${esc(shortName(t.name))} used ${esc(title(x.ability))} here, they hit ${word(x.site)} in ${x.check[0]} of ${x.check[1]} later rounds.${x.site === s ? "" : ` The live read leans ${word(s)} because it includes every team's match history on this map.`}</p>`).join("")}
      <h3>So far this round</h3>
      ${state.seen.length ? `<ul class="seen">${state.seen.map((f) => { const [a, i] = f.split("@"), d = push(m.model, t.prior, state.seen, f).points; return `<li><span>${esc(title(a))}, ${esc(spot(i))}<br><span class="quiet">${d === 0 ? "No real change" : `${d > 0 ? "Adds" : "Takes away"} ${Math.abs(d)} percentage ${Math.abs(d) === 1 ? "point" : "points"}`}</span></span><button type="button" data-x="${esc(f)}" aria-label="Remove ${esc(title(a))} at ${esc(spot(i))}">Remove</button></li>`; }).join("")}</ul><button class="act" id="clear">Next round</button>` : `<p class="quiet">Nothing yet.</p>`}
    </section></div>`;
  main.querySelectorAll(".zone").forEach((g) => {
    const go = () => {
      state.zone = +g.dataset.z;
      state.showAllFeatures = false;
      live();
      [...main.querySelectorAll(".zone")].find((zone) => +zone.dataset.z === state.zone)?.focus();
    };
    g.addEventListener("click", go);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
  main.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => {
    const feature = b.dataset.f;
    state.seen.push(feature);
    live();
    [...main.querySelectorAll("[data-x]")].find((button) => button.dataset.x === feature)?.focus();
  }));
  main.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", () => {
    const feature = b.dataset.x;
    state.seen = state.seen.filter((f) => f !== feature);
    live();
    [...main.querySelectorAll("[data-f]")].find((button) => button.dataset.f === feature)?.focus();
  }));
  $("#show-all")?.addEventListener("click", () => {
    const shown = new Set([...main.querySelectorAll("[data-f]")].map((button) => button.dataset.f));
    state.showAllFeatures = true;
    live();
    [...main.querySelectorAll("[data-f]")].find((button) => !shown.has(button.dataset.f))?.focus();
  });
  $("#clear")?.addEventListener("click", () => {
    state.seen = [];
    state.zone = null;
    state.showAllFeatures = false;
    live();
    main.querySelector(".zone")?.focus();
  });
}

/* ---------- drill ---------- */
const SPEED = 2;
function drill() {
  const m = state.map;
  if (!m.drill.length) { main.innerHTML = `<h2>No drill rounds on this map yet</h2>`; return; }
  state.drill ??= { i: 0, you: 0, tool: 0, t: 0, call: null, running: false };
  const d = state.drill;
  if (d.i >= m.drill.length) {
    main.innerHTML = `<h2>You got ${d.you} of ${m.drill.length} right. Rival Report got ${d.tool}.</h2>
      <p class="lead">These rounds come from later matches Rival Report did not use to make its read.</p>
      <button class="act main" id="again">Play again</button>`;
    $("#again").addEventListener("click", () => { state.drill = null; drill(); });
    return;
  }
  const q = m.drill[d.i], done = d.call !== null, s = best(q.read);
  main.innerHTML = `<h2>${done ? (d.call === q.site ? "Right" : "Not this time") + `. They planted at the ${inline(q.site)}.` : "Which site are they going to hit?"}</h2>
    <p class="lead">${esc(q.team)} attacking ${esc(q.vs)}, ${day(q.date)}. Match round ${q.n}; drill position ${d.i + 1} of ${m.drill.length}.</p>
    <div class="two">${board(`<g id="marks"></g>`, `<span id="clock"></span>`)}<section>
      ${done ? `<h3>Rival Report read</h3>${splitBar(q.read)}<p>${s === q.site ? "It got this one right" : "It got this one wrong"}, with ${Math.round(q.read[s] * 100)}% on the ${inline(s)}.</p>` : ""}
      ${done ? `<p><button class="act main" id="next">${d.i + 1 === m.drill.length ? "See your score" : "Next round"}</button></p>`
        : d.running || d.t ? `<div class="calls">${m.sites.map((w, i) => `<button class="act" data-c="${i}" style="background:${colour(i)}">${esc(w)}</button>`).join("")}</div><p class="quiet">Call it as early as you dare. Keys 1 to ${m.sites.length} work too.</p>`
        : `<p>Watch the first ${state.index.window} seconds of utility, then call the site.</p><p><button class="act main" id="go">Start the round</button></p>`}
      <ol id="cues" class="cues"></ol><div class="score"><span><b>${d.you}</b>You</span><span><b>${d.tool}</b>Rival Report</span></div></section></div>`;
  paint(q);
  $("#go")?.addEventListener("click", () => { d.running = true; drill(); run(q); });
  $("#next")?.addEventListener("click", () => { d.i++; d.t = 0; d.call = null; drill(); $("#go")?.focus(); });
  main.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => call(+b.dataset.c)));
}

function call(c) {
  const d = state.drill, q = state.map.drill[d?.i];
  if (!q || d.call !== null || !(d.running || d.t) || c >= state.map.sites.length) return;
  clearInterval(ticker);
  d.running = false; d.call = c; d.t = state.index.window;
  d.you += c === q.site; d.tool += best(q.read) === q.site;
  drill();
}

function run(q) {
  clearInterval(ticker);
  const start = performance.now();
  ticker = setInterval(() => {
    const d = state.drill;
    if (!d || !$("#marks")) return clearInterval(ticker);
    d.t = Math.min(state.index.window, ((performance.now() - start) / 1000) * SPEED);
    paint(q);
    if (d.t >= state.index.window) { d.running = false; clearInterval(ticker); }
  }, 100);
}

function paint(q) {
  const d = state.drill, now = q.marks.filter((k) => k.t <= d.t);
  const used = [];
  $("#marks").innerHTML = now.map((k, i) => {
    let [x, y] = k.at;
    // Several casts from one spot: fan the numbers out so each stays readable
    for (let turn = 0; used.some((u) => Math.hypot(u[0] - x, u[1] - y) < 0.034) && turn < 40; turn++) {
      const r = 0.036 * (1 + Math.floor(turn / 8)), a = (turn * Math.PI) / 4;
      x = k.at[0] + r * Math.cos(a); y = k.at[1] + r * Math.sin(a);
    }
    used.push([x, y]);
    return `<circle cx="${x}" cy="${y}" r=".017" fill="var(--ink)" stroke="#fff" stroke-width=".003"/>
      <text x="${x}" y="${y + 0.008}" font-size=".022" font-weight="600" text-anchor="middle" style="fill:#fff">${i + 1}</text>`;
  }).join("");
  $("#cues").innerHTML = now.map((k) => `<li>${esc(title(k.what))} <span class="quiet">${k.who ? esc(title(k.who)) + ", " : ""}${Math.floor(k.t)} s</span></li>`).join("");
  $("#clock").textContent = `${Math.floor(d.t)} of ${state.index.window} seconds, played at double speed.`;
}

/* ---------- proof ---------- */
function proof() {
  const x = state.index, p = x.proof, h = p.habit, t = p.tells, tm = p.tells_later.team, mp = p.tells_later.map;
  const finalSummary = finalTestSummary(p.final_test);
  const bar = (label, v, on) => `<span>${label}</span><i class="${on ? "on" : ""}" style="width:${v}%"></i><b>${v}%</b>`;
  const later = (g, name) => (g.later_n ? `<h4 style="margin:18px 0 8px">${name}: ${num(g.tells)} habits, ${num(g.later_n)} later rounds</h4><div class="bars">${bar("When found", pct(g.found_right, g.found_n))}${bar("Later matches", pct(g.later_right, g.later_n), 1)}${bar("Team's usual site in later matches", pct(g.expected, g.later_n))}</div>` : "");
  main.innerHTML = `${finalSummary ? `<h2>${esc(finalSummary)}</h2><p class="lead">${esc(finalTestDetails(p.final_test))}</p>` : ""}
    <p class="lead">Live read: Rival Report was right in ${t.right.toLocaleString("en-US")} of ${t.n.toLocaleString("en-US")} later rounds (${pct(t.right, t.n)}%), while guessing each team's usual site from earlier matches was right ${pct(h.right, h.n)}% of the time.</p>
    <div class="proof">
      <section><h3>Calling the site at ${x.window} seconds</h3><div class="bars">${bar("Team's usual site in earlier matches", pct(h.right, h.n))}${bar("Rival Report", pct(t.right, t.n), 1)}</div>
        <p class="quiet">Both guess on the same rounds. A blind call is correct 50% of the time on a two-site map and about 33% on a three-site map.</p></section>
      <section><h3>When it says a number, does it mean it?</h3><table><thead><tr><th>It said</th><th>Rounds</th><th>It was right</th></tr></thead><tbody>
        ${p.bins.filter((b) => b[1] >= 20).map((b) => `<tr><td>${Math.round((100 * b[3]) / b[1])}%</td><td>${b[1].toLocaleString("en-US")}</td><td>${pct(b[2], b[1])}%</td></tr>`).join("")}</tbody></table><p class="quiet">${calibrationSummary(p.bins)}</p></section>
      <section><h3>Do habits last?</h3><p>Each habit is found in a team's earlier matches, then checked in its later ones.</p>${later(tm, "A team's own habits")}${later(mp, "Other habits, most of them shared across teams")}
        <p class="quiet">Habits shared by many teams held up better in later matches than habits unique to one opponent. Trust the shared habits first.</p></section>
      <section><h3>Do setups last?</h3><p>${esc(setupsTestDetails(p.setups_test))}</p>
        <div class="bars">${bar("This team", pct(p.setups_test.repeated, p.setups_test.checks), 1)}${bar("Other teams at the same spot", pct(p.setups_test.expected, p.setups_test.checks))}</div><p>${esc(setupsTestValue(p.setups_test))}</p><p class="quiet">${esc(setupsTestLimit(p.setups_test))}</p></section>
      <section><h3>What this cannot tell you</h3><ul style="padding-left:20px;margin-top:0">
        <li>We read ${x.matches.toLocaleString("en-US")} matches. ${x.used.toLocaleString("en-US")} of ${x.total_rounds.toLocaleString("en-US")} rounds reached a plant after ${x.window} seconds. Rounds stopped earlier have no known target.</li>
        <li>A defender may not see or hear everything listed here.</li>
        <li>Fakes are in the numbers. They are part of why no read is perfect.</li></ul></section></div>${evidenceNote}`;
}

const none = () => { main.innerHTML = `<h2>No team has enough rounds on this map</h2>`; };

/* ---------- shell ---------- */
const PAGES = { sheet: tellSheet, setups, report, live, drill, proof };
const page = () => PAGES[location.hash.slice(1).split("/")[0]] ? location.hash.slice(1).split("/")[0] : "sheet";
function draw() {
  clearInterval(ticker);
  if (state.drill && state.drill.call === null) Object.assign(state.drill, { running: false, t: 0 });
  const now = page();
  document.querySelectorAll("nav a").forEach((a) => a.hash === "#" + now ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  teamSel.parentElement.hidden = now === "drill" || now === "proof";
  mapSel.parentElement.hidden = now === "proof";
  PAGES[now]();
}
function pickTeam(id) {
  state.team = state.map.teams.find((t) => t.id === id) || state.map.teams.find((t) => sheetIsHome(t))
    || [...state.map.teams].sort((a, b) => b.tells.length - a.tells.length)[0];
  Object.assign(state, { open: 0, seen: [], zone: null, showAllStart: false, showAllFeatures: false, setupAgent: "", setupAbility: "", setupRecent: false });
  teamSel.value = state.team?.id ?? "";
}
let asked = 0;
async function pickMap(id, team) {
  const mine = ++asked, map = await loadMap(id);
  if (mine !== asked) return; // a newer choice was made while this one loaded
  state.map = map;
  state.drill = null;
  mapSel.value = id;
  teamSel.innerHTML = state.map.teams.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("");
  pickTeam(team);
}
mapSel.addEventListener("change", async () => {
  const current = state.map?.map;
  const requested = mapSel.value;
  try { await pickMap(mapSel.value, state.team?.id); draw(); }
  catch { if (mapSel.value !== requested) return; mapSel.value = current; showMapLoadError(requested); }
});
teamSel.addEventListener("change", () => { pickTeam(teamSel.value); draw(); });
addEventListener("hashchange", () => { draw(); scrollTo(0, 0); });
addEventListener("keydown", (e) => { if (page() === "drill" && /^[1-3]$/.test(e.key) && e.target.tagName !== "SELECT") call(+e.key - 1); });

try {
  try { state.index = await load("data/index.json"); } catch { state.base = "sample"; state.index = await load("sample/index.json"); }
  $("#sample").hidden = !state.index.sample;
  const ids = state.index.maps.map((m) => m.id);
  mapSel.innerHTML = ids.map((m) => `<option value="${m}">${title(m)}</option>`).join("");
  const q = new URLSearchParams(location.search);
  let initialId = ids.includes(q.get("map")) ? q.get("map") : ids.includes("lotus") ? "lotus" : ids[0];
  let initialTeam = q.get("team");
  if (!ids.includes(q.get("map"))) {
    const results = await Promise.allSettled(ids.map(loadMap));
    mapScanStarted = true;
    mapScanReady = true;
    state.mapScanFailed = results.some((result) => result.status === "rejected");
    const all = [...loadedMaps].map(([id, map]) => ({ ...map, id }));
    const preferred = openingSheet(all) ?? defaultSheetMap(all);
    if (preferred && ids.includes(preferred.mapId)) {
      initialId = preferred.mapId;
      initialTeam ??= preferred.teamId;
    } else if (!loadedMaps.has(initialId)) {
      initialId = ids.find((id) => loadedMaps.has(id)) ?? initialId;
    }
  }
  await pickMap(initialId, initialTeam);
  $("#foot").textContent = state.index.sample ? "Rival Report by PHPatch. Showing invented sample data."
    : "Rival Report by PHPatch. Match data provided by GRID, © GRID eSports GmbH and Riot Games, Inc. Ability positions © 2026 Cloud9 Esports, Inc. Rival Report isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Not endorsed by Cloud9, JetBrains or GRID.";
  draw();
  if (!mapScanStarted) void scanMaps(initialId);
} catch (err) {
  main.innerHTML = `<h2>The data files did not load</h2><p role="alert">Check that the data index and selected map JSON files are present and valid. For sample data, run <code>python -m firsttell.build --sample</code>, then serve the <code>web</code> folder.</p>`;
  console.error(err);
}
