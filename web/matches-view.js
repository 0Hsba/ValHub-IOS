import { shareScoreboard } from "./share.js";
import { shownName, getNote, setNote } from "./prefs.js";
import { resolveMap, resolveAgent, resolveTier, getWeapons } from "./assets.js";

// Plain-language takeaways from a scoreboard, from the owner's point of view. Only states what the numbers show.
export function coachTips(d) {
  const me = d.players.find((p) => p.isMe);
  if (!me) return [];
  const team = d.players.filter((p) => p.teamId === me.teamId);
  const avg = (f) => team.reduce((a, p) => a + f(p), 0) / team.length;
  const tips = [];
  if (me.hs < 18) tips.push(`Headshot rate was ${me.hs}%. Keep your crosshair at head height while moving between angles.`);
  else if (me.hs >= 30) tips.push(`Strong aim: ${me.hs}% headshots.`);
  if (me.firstDeaths >= 3 && me.firstDeaths > me.firstKills) tips.push(`You died first in ${me.firstDeaths} rounds against ${me.firstKills} first kills. Let a teammate or a utility make the first contact.`);
  else if (me.firstKills > me.firstDeaths && me.firstKills >= 3) tips.push(`You opened well: ${me.firstKills} first kills against ${me.firstDeaths} first deaths.`);
  if (me.deaths > me.kills + 3) tips.push(`${me.kills} kills for ${me.deaths} deaths. Trading with a teammate nearby usually helps.`);
  const teamAdr = Math.round(avg((p) => p.adr));
  if (me.adr < teamAdr * 0.8) tips.push(`Your damage per round (${me.adr}) was below your team's average (${teamAdr}).`);
  else if (me.adr > teamAdr * 1.2) tips.push(`Your damage per round (${me.adr}) was above your team's average (${teamAdr}).`);
  if (!tips.length) tips.push("An even game: no big gap stands out in these numbers.");
  return tips;
}

// Head-to-head lines: who you beat most and who beat you most (needs detail.duels from the worker).
export function duelLines(d) {
  const byId = new Map(d.players.map((p) => [p.puuid, p]));
  return (d.duels ?? []).filter((x) => byId.has(x.puuid)).map((x) => ({ ...x, player: byId.get(x.puuid) }))
    .sort((a, b) => b.deaths - a.deaths || b.kills - a.kills);
}

// Weapon kill counts with readable names (weapon ids map to the weapon list, others keep their label).
export function weaponLines(weaponKills, weapons) {
  const names = new Map(weapons.map((w) => [String(w.uuid).toLowerCase(), w.displayName]));
  return (weaponKills ?? []).map((x) => ({ name: names.get(String(x.weapon).toLowerCase()) ?? (/^[0-9a-f-]{36}$/i.test(x.weapon) ? "Ability" : x.weapon), count: x.count }));
}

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
  const who = p.name ? shownName(`${p.name}#${p.tag ?? ""}`) : "Hidden player";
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

  const shareBtn = el("button", { className: "pv-chip", textContent: "Share scoreboard", onclick: async () => {
    shareBtn.disabled = true;
    try { await shareScoreboard(d); } catch { /* share sheet cancelled */ }
    shareBtn.disabled = false;
  } });
  const out = [el("button", { className: "back", textContent: "← Matches", onclick: onBack }), head, el("div", { className: "pv-row", style: "margin-bottom:10px" }, shareBtn)];
  const duels = duelLines(d).filter((x) => x.player.teamId !== d.myTeamId);
  const tips = coachTips(d);
  if (tips.length) out.push(el("h2", { textContent: "Coach" }), el("div", { className: "card" }, ...tips.map((t) => el("p", { className: "price", textContent: "• " + t }))));
  if (duels.length) {
    out.push(el("h2", { textContent: "Duels (enemy team)" }), el("div", { className: "card" }, ...duels.map((x) => {
      const nm = x.player.name ? shownName(`${x.player.name}#${x.player.tag ?? ""}`) : "Hidden player";
      const agent = el("span"); resolveAgent(x.player.agentId).then((a) => { agent.textContent = a.name; });
      return el("p", { className: "price" }, `${nm} (`, agent, `): you killed them ${x.kills}×, they killed you ${x.deaths}×`);
    })));
  }
  const note = el("textarea", { className: "search", placeholder: "Your note on this game (stays on this phone)…", value: getNote(d.matchId), rows: 2 });
  note.oninput = () => setNote(d.matchId, note.value);
  out.push(el("h2", { textContent: "Note" }), note);
  for (const [label, id] of [["Your team", d.myTeamId], ["Enemy team", other?.teamId]]) {
    const rows = d.players.filter((p) => p.teamId === id);
    if (!rows.length) continue;
    out.push(el("h2", { textContent: label }), el("div", { className: "board" }, ...rows.map(playerRow)));
  }

  if (d.weaponKills?.length) {
    const box = el("div", { className: "card" });
    getWeapons().then((ws) => { box.append(...weaponLines(d.weaponKills, ws).map((w) => el("p", { className: "price", textContent: `${w.name}: ${w.count} kill${w.count > 1 ? "s" : ""}` }))); });
    out.push(el("h2", { textContent: "Your kills by weapon" }), box);
  }
  out.push(el("h2", { textContent: "Rounds (tap a round for its kill feed)" }));
  const feed = el("div", { className: "card", hidden: true });
  const nameOf = (id) => { const p = d.players.find((x) => x.puuid === id); return p ? (p.name ? shownName(p.name) : "Hidden") : "?"; };
  const rounds = el("div", { className: "rounds" });
  d.rounds.forEach((r, i) => {
    const [sym, text] = roundReason(r.result);
    const c = el("span", { className: `round tapround ${r.winningTeam === d.myTeamId ? "win" : "loss"}`, title: `Round ${r.n} · ${text}`, textContent: sym });
    c.onclick = async () => {
      const ws = await getWeapons();
      const wn = new Map(ws.map((w) => [String(w.uuid).toLowerCase(), w.displayName]));
      feed.hidden = false;
      feed.replaceChildren(el("div", { className: "name", textContent: `Round ${r.n} · ${text}` }),
        ...(r.kills?.length ? r.kills.map((k) => el("p", { className: "price", textContent: `${k.t}s  ${nameOf(k.killer)} → ${nameOf(k.victim)}${wn.get(String(k.weapon).toLowerCase()) ? ` (${wn.get(String(k.weapon).toLowerCase())})` : ""}` })) : [el("p", { className: "price", textContent: "No kills this round." })]));
    };
    c.style.setProperty("--i", i);
    rounds.append(c);
  });
  out.push(rounds, feed, el("p", { className: "price", textContent: "E eliminated · B spike detonated · D spike defused · S surrender · T time" }));
  root.replaceChildren(...out);
}

// loadDetail(matchId) -> Promise<detail>
export const filterMatches = (matches, f) => matches.filter((m) => (f.result === "all" || (f.result === "win" ? m.won === true : m.won === false)) && (f.map === "all" || m.mapId === f.map));

export function renderMatches(root, data, loadDetail) {
  const f = { result: "all", map: "all" };
  const list = () => {
    root.replaceChildren();
    if (!data.matches.length) { root.textContent = "No recent competitive matches."; return; }
    const chips = el("div", { className: "pv-row", style: "margin-bottom:10px" }, ...[["all", "All"], ["win", "Wins"], ["loss", "Losses"]].map(([k, t]) =>
      el("button", { className: `pv-chip ${f.result === k ? "on" : ""}`, textContent: t, onclick: () => { f.result = k; root.classList.add("still"); list(); } })));
    const maps = [...new Set(data.matches.map((m) => m.mapId))];
    const sel = el("select", { className: "search", style: "width:auto;margin:0", onchange: () => { f.map = sel.value; root.classList.add("still"); list(); } }, el("option", { value: "all", textContent: "All maps" }));
    for (const id of maps) { const o = el("option", { value: id, textContent: id.split("/").pop() }); resolveMap(id).then((mp) => { o.textContent = mp.name; }); sel.append(o); }
    sel.value = f.map;
    chips.append(sel);
    root.append(chips);
    const shown = filterMatches(data.matches, f);
    if (!shown.length) { root.append(el("div", { className: "notice", textContent: "No match for this filter." })); return; }
    const grid = el("div", { className: "grid" });
    for (const m of shown) {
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
