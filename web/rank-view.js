import { resolveTier, resolveMap, resolveAgent, getSeasons } from "./assets.js";
import { shownName } from "./prefs.js";
import { getHistory } from "./api.js";
import { downloadCsv } from "./export.js";

export function formatDelta(n) {
  return n > 0 ? `+${n}` : n < 0 ? `-${Math.abs(n)}` : "±0";
}

// Counter that climbs to the value (instant if reduced motion is on).
function countUp(node, to, ms = 800) {
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (still || !globalThis.requestAnimationFrame) { node.textContent = to; return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min((t - t0) / ms, 1);
    node.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Net RR gained over the recent games, oldest to newest, as an SVG line.
export function rrSeries(updates) {
  let total = 0;
  return [...updates].reverse().map((u) => (total += u.rrEarned ?? 0));
}
function lineChart(pts, caption, label) {
  if (pts.length < 2) return null;
  const min = Math.min(...pts, 0), max = Math.max(...pts), span = max - min || 1;
  const W = 320, H = 110, pad = 8;
  const xy = (v, i) => `${(pad + (i / (pts.length - 1)) * (W - 2 * pad)).toFixed(1)},${(H - pad - ((v - min) / span) * (H - 2 * pad)).toFixed(1)}`;
  const zeroY = (H - pad - ((0 - min) / span) * (H - 2 * pad)).toFixed(1);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "rrchart"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label);
  const zero = document.createElementNS(ns, "line");
  for (const [k, v] of Object.entries({ x1: pad, x2: W - pad, y1: zeroY, y2: zeroY, class: "zero" })) zero.setAttribute(k, v);
  const line = document.createElementNS(ns, "polyline");
  line.setAttribute("points", pts.map(xy).join(" ")); line.setAttribute("class", "line");
  svg.append(zero, line);
  return el("div", { className: "card" }, el("div", { className: "price", textContent: caption }), svg);
}
function rrChart(updates) {
  const pts = rrSeries(updates);
  if (pts.length < 2) return null;
  return lineChart(pts, `Net RR over the last ${pts.length} games: ${formatDelta(pts.at(-1))}`, `Net RR over the last ${pts.length} games`);
}
// ACS per game over the kept history, with the average of the first and second half as the trend.
export function acsTrend(trend) {
  if (trend.length < 4) return null;
  const avg = (a) => Math.round(a.reduce((x, t) => x + t.acs, 0) / a.length);
  const half = Math.floor(trend.length / 2);
  return { first: avg(trend.slice(0, half)), last: avg(trend.slice(half)) };
}
function acsChart(trend) {
  const t = acsTrend(trend ?? []);
  if (!t) return null;
  return lineChart(trend.map((x) => x.acs), `ACS over your last ${trend.length} games: ${t.first} → ${t.last} (older half → newer half)`, "ACS trend");
}

// "Episode 9 Act 2" style label for a season id (falls back to a short id).
export function seasonLabel(id, seasons) {
  const lc = (x) => String(x ?? "").toLowerCase();
  const s = seasons.find((x) => lc(x.uuid) === lc(id));
  if (!s) return `Season ${String(id).slice(0, 4)}`;
  const parent = seasons.find((x) => lc(x.uuid) === lc(s.parentUuid));
  return parent ? `${parent.displayName} · ${s.displayName}` : s.displayName;
}

function seasonList(rank) {
  if (!rank.seasons?.length) return [];
  const list = el("div", { className: "grid" });
  for (const x of rank.seasons.slice(0, 8)) {
    const label = el("span", { className: "name", textContent: "…" });
    const tier = el("span", { className: "price" });
    getSeasons().then((all) => { label.textContent = seasonLabel(x.id, all); });
    resolveTier(x.tier).then((t) => { tier.textContent = `${t.name} · ${x.wins}W of ${x.games} games (${Math.round((x.wins / x.games) * 100)}% WR)`; });
    list.append(el("div", { className: "card" }, label, tier));
  }
  return [el("h2", { textContent: "Seasons" }), list];
}

function mateList(rank) {
  if (!rank.mates?.length) return [];
  return [el("h2", { textContent: "Frequent teammates" }), el("div", { className: "grid" }, ...rank.mates.map((m) =>
    el("div", { className: "card" }, el("span", { className: "name", textContent: m.name ? shownName(`${m.name}#${m.tag ?? ""}`) : "Unknown player" }),
      el("span", { className: "price", textContent: `${m.games} games together · ${m.winRate}% WR` }))))];
}

// Win rate by time of day and by how many games you already played that day.
export function sessionPatterns(trend) {
  const blocks = { "Morning (6–12)": [], "Afternoon (12–18)": [], "Evening (18–24)": [], "Night (0–6)": [] };
  const key = (h) => (h >= 6 && h < 12 ? "Morning (6–12)" : h >= 12 && h < 18 ? "Afternoon (12–18)" : h >= 18 ? "Evening (18–24)" : "Night (0–6)");
  const perDay = new Map(), early = [], late = [];
  for (const t of [...trend].sort((a, b) => a.at - b.at)) {
    const d = new Date(t.at);
    blocks[key(d.getHours())].push(t);
    const day = d.toDateString(), n = (perDay.get(day) ?? 0) + 1;
    perDay.set(day, n);
    (n <= 2 ? early : late).push(t);
  }
  const rate = (a) => ({ games: a.length, winRate: a.length ? Math.round((a.filter((t) => t.won === true).length / a.length) * 100) : null });
  return { blocks: Object.entries(blocks).map(([label, a]) => ({ label, ...rate(a) })).filter((b) => b.games), early: rate(early), late: rate(late) };
}

function patternCard(trend) {
  if ((trend ?? []).length < 8) return [];
  const p = sessionPatterns(trend);
  const lines = p.blocks.map((b) => `${b.label}: ${b.winRate}% WR in ${b.games} games`);
  if (p.early.games >= 3 && p.late.games >= 3) lines.push(`Your first 2 games of the day: ${p.early.winRate}% WR · from the 3rd on: ${p.late.winRate}% WR`);
  return [el("h2", { textContent: "When you win" }), el("div", { className: "card" }, ...lines.map((t) => el("p", { className: "price", textContent: t })))];
}

function breakdown(title, rows, resolve) {
  if (!rows?.length) return [];
  const list = el("div", { className: "grid" });
  for (const r of rows) {
    const name = el("span", { className: "name" });
    const img = el("img", { alt: "", className: "agent-icon" });
    resolve(r.id).then((x) => { name.textContent = x.name; if (x.icon) img.src = x.icon; else img.hidden = true; });
    list.append(el("div", { className: "card row brk" }, img, name,
      el("span", { className: "price", textContent: `${r.games}g · ${r.winRate}% WR · K/D ${r.kd} · HS ${r.hs}%` })));
  }
  return [el("h2", { textContent: title }), list];
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export function renderRank(root, rank) {
  root.replaceChildren();
  const icon = el("img", { alt: "" });
  const name = el("div", { className: "name" });
  const num = el("b", { textContent: "0" });
  const line = el("div", { className: "rr-line" }, num, el("small", { textContent: "/ 100 RR" }));
  const info = el("div", {}, name, line);
  const bar = el("div", { className: "bar" }, el("i", { style: `width:${Math.min(rank.rr, 100)}%` }));
  const delta = el("div", { className: `delta price ${rank.lastChange < 0 ? "neg" : "pct"}`, textContent: `${formatDelta(rank.lastChange)} RR last match` });
  const head = el("div", { className: "card rank-hero" }, icon, info, bar, delta);
  resolveTier(rank.tier).then((i) => { name.textContent = i.name; icon.src = i.icon; });
  if (rank.tier === 0) { line.replaceChildren(); name.textContent = "Not ranked yet"; bar.hidden = true; delta.hidden = true; }
  else countUp(num, rank.rr);

  const list = el("div", { className: "grid" });
  for (const u of rank.updates) {
    const map = el("span", { className: "name" });
    const d = el("span", { className: u.rrEarned < 0 ? "neg" : "pct", textContent: `${formatDelta(u.rrEarned)} RR · ${u.rrAfter}` });
    resolveMap(u.mapId).then((m) => { map.textContent = m.name; });
    list.append(el("div", { className: "card row" }, map, d));
  }
  root.append(head);
  if (rank.stats) {
    const st = rank.stats;
    const tiles = [
      ["K/D", st.kd], ["KDA", st.kda], ["Headshot %", `${st.hs}%`], ["Win rate", `${st.winRate}%`],
      ["ACS", st.acs], ["ADR", st.adr], ["Kills / game", st.killsPerGame], ["Deaths / game", st.deathsPerGame],
      ["Assists / game", st.assistsPerGame], ["First kills / game", st.firstKillsPerGame], ["Team MVP", `${st.mvps ?? 0} / ${st.games}`],
    ];
    root.append(el("h2", { textContent: `Last ${st.games} competitive games (kept between visits)` }),
      el("div", { className: "stat-grid" }, ...tiles.map(([k, v]) => el("div", { className: "card stat" }, el("b", { textContent: v }), el("small", { textContent: k })))));
  }
  const chart = rrChart(rank.updates);
  if (chart) root.append(el("h2", { textContent: "RR curve" }), chart);
  root.append(...mateList(rank), ...seasonList(rank));
  root.append(...patternCard(rank.trend));
  const acs = acsChart(rank.trend);
  if (acs) root.append(el("h2", { textContent: "ACS trend" }), acs);
  root.append(...breakdown("By agent", rank.byAgent, resolveAgent), ...breakdown("By map", rank.byMap, resolveMap));
  const exportBtn = el("button", { className: "pv-chip", textContent: "Export history (CSV)", onclick: async () => {
    exportBtn.disabled = true;
    try { await downloadCsv((await getHistory()).history); } catch { alert("Couldn't export the history."); }
    exportBtn.disabled = false;
  } });
  root.append(el("div", { className: "pv-row", style: "margin:12px 0" }, exportBtn));
  root.append(el("h2", { textContent: "Recent competitive matches" }), list);
}
