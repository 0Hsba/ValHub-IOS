import { resolveMap, resolveAgent, resolveTier } from "./assets.js";

export const formatDuration = (ms) => `${Math.round(ms / 60000)} min`;
export const kdaRatio = (k, d, a) => ((k + a) / Math.max(d, 1)).toFixed(2);

const QUEUES = { competitive: "Competitive", unrated: "Unrated", spikerush: "Spike Rush", deathmatch: "Deathmatch", swiftplay: "Swiftplay", premier: "Premier", hurm: "Team Deathmatch" };
export const queueName = (q) => QUEUES[String(q ?? "").toLowerCase()] ?? (q ? String(q) : "Match");

// Round end reasons -> short symbol + label (shown in the round timeline).
const REASONS = {
  Elimination: ["E", "Eliminated the enemy team"],
  Detonate: ["B", "Spike detonated"],
  "Bomb detonated": ["B", "Spike detonated"],
  Defuse: ["D", "Spike defused"],
  "Bomb defused": ["D", "Spike defused"],
  Surrendered: ["S", "Surrendered"],
  Time: ["T", "Time ran out"],
};
export const roundReason = (r) => REASONS[r] ?? ["", r || "Round"];

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const when = (ms) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Scoreboard row of one player.
function playerRow(p) {
  const img = el("img", { alt: "", className: "agent-icon" });
  const rank = el("img", { alt: "", className: "rank-icon" });
  const agentName = el("span");
  resolveAgent(p.agentId).then((a) => { img.src = a.icon; img.alt = a.name; agentName.textContent = a.name; });
  if (p.tier) resolveTier(p.tier).then((t) => { rank.src = t.icon; rank.alt = t.name; }); else rank.hidden = true;
  const who = p.name ? `${p.name}#${p.tag ?? ""}` : "Hidden player";
  return el("div", { className: `prow ${p.isMe ? "me" : ""}` },
    img,
    el("div", { className: "pname" }, el("div", { className: "name", textContent: who }), el("div", { className: "price" }, agentName, rank)),
    el("div", { className: "pstat" }, el("b", { textContent: p.acs }), el("small", { textContent: "ACS" })),
    el("div", { className: "pstat wide" }, el("b", { textContent: `${p.kills}/${p.deaths}/${p.assists}` }), el("small", { textContent: `ADR ${p.adr} · HS ${p.hs}% · FB ${p.firstKills}` })));
}

export function renderMatchDetail(root, d, onBack) {
  const mapEl = el("span");
  resolveMap(d.mapId).then((m) => { mapEl.textContent = m.name; });
  const mine = d.teams.find((t) => t.teamId === d.myTeamId);
  const other = d.teams.find((t) => t.teamId !== d.myTeamId);
  const won = mine ? mine.won : null;
  const head = el("div", { className: `card match ${won === null ? "" : won ? "win" : "loss"}` },
    el("div", { className: "row" }, el("span", { className: "name" }, mapEl),
      el("span", { className: "score", textContent: `${mine?.roundsWon ?? 0} – ${other?.roundsWon ?? 0}` })),
    el("div", { className: "price", textContent: `${won === null ? "" : won ? "Victory" : "Defeat"} · ${queueName(d.queue)} · ${formatDuration(d.lengthMs)} · ${when(d.startedAt)}` }));

  const out = [el("button", { className: "back", textContent: "← Matches", onclick: onBack }), head];
  for (const [label, id] of [["Your team", d.myTeamId], ["Enemy team", other?.teamId]]) {
    const rows = d.players.filter((p) => p.teamId === id);
    if (!rows.length) continue;
    out.push(el("h2", { textContent: label }), el("div", { className: "board" }, ...rows.map(playerRow)));
  }

  out.push(el("h2", { textContent: "Rounds" }));
  const rounds = el("div", { className: "rounds" });
  d.rounds.forEach((r, i) => {
    const [sym, text] = roundReason(r.result);
    const c = el("span", { className: `round ${r.winningTeam === d.myTeamId ? "win" : "loss"}`, title: `Round ${r.n} · ${text}`, textContent: sym });
    c.style.setProperty("--i", i);
    rounds.append(c);
  });
  out.push(rounds, el("p", { className: "price", textContent: "E eliminated · B spike detonated · D spike defused · S surrender · T time" }));
  root.replaceChildren(...out);
}

// loadDetail(matchId) -> Promise<detail>
export function renderMatches(root, data, loadDetail) {
  const list = () => {
    root.replaceChildren();
    if (!data.matches.length) { root.textContent = "No recent competitive matches."; return; }
    const grid = el("div", { className: "grid" });
    for (const m of data.matches) {
      const card = el("div", { className: `card tap match ${m.won === null ? "" : m.won ? "win" : "loss"}` });
      const agent = el("span", { className: "name" });
      const mapEl = el("span");
      const top = el("div", { className: "row" }, agent, el("span", { className: "score", textContent: `${m.score.own} – ${m.score.enemy}` }));
      const sub = el("div", { className: "price" }, mapEl, ` · ${formatDuration(m.lengthMs)} · ${m.kills}/${m.deaths}/${m.assists} (KDA ${kdaRatio(m.kills, m.deaths, m.assists)})`);
      const rounds = el("div", { className: "rounds" });
      m.rounds.forEach((r, i) => {
        const c = el("span", { className: `round ${r.won ? "win" : "loss"}`, title: `Round ${r.n} · ${r.kills} kill(s) · ${r.damage} damage`, textContent: r.kills || "" });
        c.style.setProperty("--i", i);
        rounds.append(c);
      });
      card.addEventListener("click", async () => {
        if (card.dataset.busy) return;
        card.dataset.busy = "1"; card.classList.add("loading");
        try { renderMatchDetail(root, await loadDetail(m.matchId), () => { root.classList.add("still"); list(); }); window.scrollTo(0, 0); }
        catch { card.classList.remove("loading"); delete card.dataset.busy; alert("Couldn't load this match."); }
      });
      resolveAgent(m.agentId).then((a) => { agent.textContent = a.name; });
      resolveMap(m.mapId).then((mp) => { mapEl.textContent = mp.name; });
      card.append(top, sub, rounds); grid.append(card);
    }
    root.append(grid);
  };
  list();
}
