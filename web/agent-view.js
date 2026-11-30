import { getAgentList, resolveMap } from "./assets.js";

const lc = (x) => String(x).toLowerCase();

// Only unlocked agents are offered.
export function agentsToShow(agents, owned) {
  const set = new Set(owned.map(lc));
  return agents.filter((a) => set.has(lc(a.uuid)));
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// act(action: "select"|"lock", agentId, matchId)
export async function renderAgent(root, st, act) {
  if (st.state === "idle") {
    root.replaceChildren(el("div", { className: "notice", textContent: "Not in agent select. This page updates by itself as soon as you enter agent select." }));
    return;
  }
  const agents = await getAgentList();
  const byId = new Map(agents.map((a) => [lc(a.uuid), a]));
  const mine = st.myAgent ? byId.get(lc(st.myAgent)) : null;
  const mapName = el("span");
  resolveMap(st.mapId).then((m) => { mapName.textContent = m.name; });
  const parts = [el("p", { className: "timer" }, "Agent select · ", mapName)];

  if (st.locked) parts.push(el("div", { className: "notice", textContent: `Agent locked: ${mine?.name ?? "?"}` }));
  const allies = el("div", { className: "rounds" }, ...st.allies.map((a) => {
    const info = a.agentId ? byId.get(lc(a.agentId)) : null;
    return info
      ? el("img", { className: `swatch ${a.locked ? "on" : ""}`, src: info.icon, alt: info.name })
      : el("span", { className: "swatch empty" });
  }));
  parts.push(allies);

  const shown = agentsToShow(agents, st.owned);
  if (!agents.length) parts.push(el("div", { className: "notice", textContent: "Couldn't load the agent list (valorant-api.com). Check your connection and reload." }));
  else if (!shown.length) parts.push(el("div", { className: "notice", textContent: "No unlocked agents found on this account." }));
  else parts.push(el("p", { className: "price", textContent: `${shown.length} unlocked agents` }));
  const grid = el("div", { className: "grid agents" });
  for (const a of shown) {
    const sel = st.myAgent && lc(st.myAgent) === lc(a.uuid);
    grid.append(el("div", { className: `card tap ${sel ? "sel" : ""}`, onclick: () => { if (!st.locked) act("select", a.uuid, st.matchId); } },
      el("img", { src: a.icon, alt: "", loading: "lazy" }), el("div", { className: "name", textContent: a.name })));
  }
  parts.push(grid);

  if (mine && !st.locked) {
    parts.push(el("button", { className: "primary lockbar", textContent: `Lock in ${mine.name}`,
      onclick: () => { if (confirm(`Lock in ${mine.name}? This is final for this match.`)) act("lock", st.myAgent, st.matchId); } }));
  }
  root.classList.toggle("still", root.dataset.drawn === "1");
  root.dataset.drawn = "1";
  root.replaceChildren(...parts);
}
