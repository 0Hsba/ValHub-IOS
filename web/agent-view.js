import { getPlayerStats } from "./api.js";
import { shownName } from "./prefs.js";
import { getAgentList, resolveMap, resolveTier, resolveAgent } from "./assets.js";

const lc = (x) => String(x).toLowerCase();

// Only unlocked agents are offered.
export function agentsToShow(agents, owned) {
  const set = new Set(owned.map(lc));
  return agents.filter((a) => set.has(lc(a.uuid)));
}

// Games played with an agent, from a { agentId: count } map whose id case may differ.
export const gamesWith = (counts, id) => Object.entries(counts ?? {}).find(([k]) => lc(k) === lc(id))?.[1] ?? 0;

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// Lock-in only opens once every teammate has picked: the picks are then visible to the whole team.
export function lockState(st) {
  const team = st.players ?? [];
  const picked = team.filter((p) => p.agentId).length;
  return { ready: team.length > 0 && picked === team.length, picked, total: team.length };
}

const statsCache = new Map();
const recentStats = (puuid) => {
  if (!statsCache.has(puuid)) statsCache.set(puuid, getPlayerStats(puuid).then((r) => r.stats).catch(() => { statsCache.delete(puuid); return null; }));
  return statsCache.get(puuid);
};
export const formatForm = (s) => (s ? `K/D ${s.kd} · KDA ${s.kda} · HS ${s.hs}% · last ${s.games}` : "");

function playerRow(p) {
  const agent = el("img", { alt: "", className: "agent-icon" });
  const agentName = el("span");
  const rank = el("img", { alt: "", className: "rank-icon" });
  if (p.agentId) resolveAgent(p.agentId).then((a) => { agent.src = a.icon; agent.alt = a.name; agentName.textContent = a.name; });
  else { agent.className = "agent-icon empty"; agentName.textContent = "Picking…"; }
  if (p.tier) resolveTier(p.tier).then((t) => { rank.src = t.icon; rank.alt = t.name; }); else rank.hidden = true;
  const peak = el("small");
  if (p.peak) resolveTier(p.peak).then((t) => { peak.textContent = `Peak ${t.name}`; });
  const who = p.name ? shownName(`${p.name}#${p.tag ?? ""}`) : p.incognito ? "Incognito" : "Unknown player";
  const form = el("div", { className: "pform", textContent: "…" });
  recentStats(p.puuid).then((s) => { form.textContent = formatForm(s) || "No recent ranked games"; });
  const row = el("div", { className: `prow ${p.isMe ? "me" : ""}` },
    agent,
    el("div", { className: "pname" }, el("div", { className: "name", textContent: who }), el("div", { className: "price" }, agentName, rank)),
    el("div", { className: "pstat" }, el("b", { textContent: p.tier ? `${p.rr} RR` : "Unranked" }), peak),
    el("div", { className: "pstat wide" }, el("b", { textContent: p.winRate == null ? "–" : `${p.winRate}% WR` }),
      el("small", { textContent: `${p.games ?? 0} games${p.level ? ` · Lvl ${p.level}` : ""}` })),
    form);
  return row;
}

function team(title, players) {
  return [el("h2", { textContent: title }), el("div", { className: "board" }, ...players.map(playerRow))];
}

// act(action: "select"|"lock", agentId, matchId)
export async function renderAgent(root, st, act, hints = null) {
  if (st.state === "idle") {
    root.replaceChildren(el("div", { className: "notice", textContent: "Not in agent select. This page updates by itself as soon as you enter agent select." }));
    return;
  }
  if (st.state === "ingame") {
    const mapEl = el("span");
    resolveMap(st.mapId).then((m) => { mapEl.textContent = m.name; });
    const mine = st.players.filter((p) => p.teamId === st.myTeamId), enemy = st.players.filter((p) => p.teamId !== st.myTeamId);
    root.replaceChildren(el("p", { className: "timer" }, "In game · ", mapEl), ...team("Your team", mine), ...team("Enemy team", enemy));
    return;
  }
  const agents = await getAgentList();
  const byId = new Map(agents.map((a) => [lc(a.uuid), a]));
  const mine = st.myAgent ? byId.get(lc(st.myAgent)) : null;
  const mapName = el("span");
  resolveMap(st.mapId).then((m) => { mapName.textContent = m.name; });
  const parts = [el("p", { className: "timer" }, "Agent select · ", mapName)];

  if (st.locked) parts.push(el("div", { className: "notice", textContent: `Agent locked: ${mine?.name ?? "?"}` }));
  parts.push(...team("Your team", st.players ?? []));

  const tip = hints?.bestByMap?.find((b) => b.map === st.mapId);
  if (tip && !st.locked) {
    const a = byId.get(lc(tip.agent));
    if (a) parts.push(el("div", { className: "notice good", textContent: `On this map your best pick has been ${a.name}: ${tip.winRate}% WR in ${tip.games} games (K/D ${tip.kd}).` }));
  }
  const shown = agentsToShow(agents, st.owned);
  if (!agents.length) parts.push(el("div", { className: "notice", textContent: "Couldn't load the agent list (valorant-api.com). Check your connection and reload." }));
  else if (!shown.length) parts.push(el("div", { className: "notice", textContent: "No unlocked agents found on this account." }));
  else parts.push(el("p", { className: "price", textContent: `${shown.length} unlocked agents` }));
  const grid = el("div", { className: "grid agents" });
  for (const a of shown) {
    const sel = st.myAgent && lc(st.myAgent) === lc(a.uuid);
    grid.append(el("div", { className: `card tap ${sel ? "sel" : ""}`, onclick: () => { if (!st.locked) act("select", a.uuid, st.matchId); } },
      el("img", { src: a.icon, alt: "", loading: "lazy" }), el("div", { className: "name", textContent: a.name }),
      ...(hints?.agentGames ? [el("div", { className: "price", textContent: gamesWith(hints.agentGames, a.uuid) ? `${gamesWith(hints.agentGames, a.uuid)} ranked games` : "Not played in kept games" })] : [])));
  }
  parts.push(grid);

  if (mine && !st.locked) {
    const ls = lockState(st);
    const btn = el("button", { className: "primary lockbar", disabled: !ls.ready,
      textContent: ls.ready ? `Lock in ${mine.name}` : `Waiting for teammates to pick (${ls.picked}/${ls.total})`,
      onclick: () => { if (confirm(`Lock in ${mine.name}? This is final for this match.`)) act("lock", st.myAgent, st.matchId); } });
    parts.push(btn);
  }
  root.classList.toggle("still", root.dataset.drawn === "1");
  root.dataset.drawn = "1";
  root.replaceChildren(...parts);
}
