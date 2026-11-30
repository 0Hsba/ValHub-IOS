import { resolveTier, resolveMap } from "./assets.js";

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
      ["Assists / game", st.assistsPerGame], ["First kills / game", st.firstKillsPerGame],
    ];
    root.append(el("h2", { textContent: `Last ${st.games} competitive games` }),
      el("div", { className: "stat-grid" }, ...tiles.map(([k, v]) => el("div", { className: "card stat" }, el("b", { textContent: v }), el("small", { textContent: k })))));
  }
  root.append(el("h2", { textContent: "Recent competitive matches" }), list);
}
