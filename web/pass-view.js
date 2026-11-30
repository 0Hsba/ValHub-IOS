import { getContractDefs, getSeasons, resolveMission, resolveItem, kindOfReward } from "./assets.js";
import { formatCountdown } from "./shop-view.js";

// Battle pass of the running act, among the player's contracts.
export function pickSeasonPass(defs, seasons, ownedIds, now = Date.now()) {
  const owned = new Set(ownedIds.map((i) => String(i).toLowerCase()));
  const active = new Set(seasons
    .filter((s) => Date.parse(s.startTime) <= now && now < Date.parse(s.endTime)).map((s) => s.uuid.toLowerCase()));
  return defs.find((d) => d.content?.relationType === "Season" && owned.has(d.uuid.toLowerCase())
    && active.has(String(d.content.relationUuid).toLowerCase())) ?? null;
}

export function levelInfo(def, levelReached, progressToNext) {
  const levels = (def.content?.chapters ?? []).flatMap((c) => c.levels ?? []);
  const maxLevel = levels.length;
  const nextXp = levels[levelReached]?.xp ?? 0;
  const ratio = nextXp > 0 ? Math.min(progressToNext / nextXp, 1) : 1;
  return { maxLevel, nextXp, ratio, done: levelReached >= maxLevel };
}

export function missionProgress(def, m) {
  const goals = def?.objectives ?? [];
  const total = goals.reduce((a, g) => a + g.value, 0) || def?.progressToComplete || 0;
  const done = goals.length
    ? goals.reduce((a, g) => a + Math.min(m.objectives.find((o) => o.id.toLowerCase() === g.objectiveUuid.toLowerCase())?.progress ?? 0, g.value), 0)
    : m.objectives.reduce((a, o) => a + o.progress, 0);
  return { done: m.complete ? total : done, total };
}

// Every tier of the pass with its reward and state, plus the free-track rewards.
// Free rewards have no level in the data, so they count as unlocked once their chapter is finished.
export function passTiers(def, levelReached) {
  const tiers = [], free = [];
  let n = 0;
  (def.content?.chapters ?? []).forEach((c, ci) => {
    for (const l of c.levels ?? []) {
      n++;
      tiers.push({ level: n, chapter: ci + 1, reward: l.reward ?? null, xp: l.xp ?? 0,
        state: n <= levelReached ? "unlocked" : n === levelReached + 1 ? "next" : "locked" });
    }
    for (const r of c.freeRewards ?? []) free.push({ chapter: ci + 1, reward: r, state: levelReached >= n ? "unlocked" : "locked" });
  });
  const unlocked = tiers.filter((t) => t.state === "unlocked").length;
  return { tiers, free, counts: { total: tiers.length, unlocked, remaining: tiers.length - unlocked } };
}

const kind = (def) => (String(def?.type).includes("Weekly") ? "weekly" : String(def?.type).includes("Daily") ? "daily" : "other");
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

function rewardCard(t, title) {
  const info = resolveItem(kindOfReward(t.reward?.type), t.reward?.uuid);
  const img = el("img", { alt: "", loading: "lazy" });
  const name = el("div", { className: "name" });
  const sub = el("div", { className: "price" });
  info.then((i) => {
    name.textContent = i.name;
    if (i.icon) img.src = i.icon; else img.replaceWith(el("div", { className: "noicon", textContent: i.label })); // e.g. titles have no picture
    const qty = t.reward?.amount > 1 ? ` ×${t.reward.amount}` : "";
    sub.textContent = `${title} · ${i.label}${qty}`;
  });
  const card = el("div", { className: `card ${t.state === "unlocked" ? "done" : ""}` }, img, name, sub);
  if (t.state === "unlocked") card.append(el("span", { className: "tag", textContent: "✓" }));
  if (t.state === "next") card.append(el("span", { className: "tag next", textContent: "NEXT" }));
  return card;
}

function passDetail(root, pass, mine, back) {
  const { tiers, free, counts } = passTiers(pass, mine.levelReached);
  const st = { filter: "remaining" };
  const body = el("div");
  const filters = [["remaining", "Remaining"], ["unlocked", "Unlocked"], ["all", "All"]];
  const seg = el("div", { className: "seg" }, ...filters.map(([k, label]) => el("button", { textContent: label, onclick: () => { st.filter = k; draw(); } })));
  seg.style.setProperty("--n", filters.length);
  const keep = (t) => st.filter === "all" || (st.filter === "unlocked" ? t.state === "unlocked" : t.state !== "unlocked");
  function draw() {
    seg.style.setProperty("--i", filters.findIndex(([k]) => k === st.filter));
    [...seg.children].forEach((b, i) => b.classList.toggle("on", filters[i][0] === st.filter));
    const t = tiers.filter(keep), f = free.filter(keep);
    const parts = [];
    if (t.length) parts.push(el("h2", { textContent: "Battle pass" }), el("div", { className: "grid two" }, ...t.map((x) => rewardCard(x, `Level ${x.level}`))));
    if (f.length) parts.push(el("h2", { textContent: "Free rewards" }), el("div", { className: "grid two" }, ...f.map((x) => rewardCard(x, `Chapter ${x.chapter}`))));
    if (!parts.length) parts.push(el("div", { className: "notice", textContent: st.filter === "remaining" ? "Everything in this pass is unlocked." : "Nothing here yet." }));
    body.replaceChildren(...parts);
  }
  const summary = el("div", { className: "card" },
    el("div", { className: "name", textContent: pass.displayName }),
    el("div", { className: "price", textContent: `Level ${mine.levelReached} / ${counts.total} · ${counts.unlocked} rewards unlocked · ${counts.remaining} remaining` }),
    el("div", { className: "bar" }, el("i", { style: `width:${Math.round((counts.unlocked / Math.max(counts.total, 1)) * 100)}%` })));
  root.replaceChildren(el("button", { className: "back", textContent: "← Battle pass", onclick: back }), summary, seg, body);
  draw();
}

export async function renderPass(root, data) {
  const [defs, seasons] = await Promise.all([getContractDefs(), getSeasons()]);
  const pass = pickSeasonPass(defs, seasons, data.contracts.map((c) => c.id));
  const mine = pass && data.contracts.find((c) => c.id.toLowerCase() === pass.uuid.toLowerCase());
  const missions = await Promise.all(data.missions.map(async (m) => ({ m, def: await resolveMission(m.id) })));

  const overview = () => {
    root.replaceChildren();
    const head = el("div", { className: "card" });
    if (pass && mine) {
      const li = levelInfo(pass, mine.levelReached, mine.progressToNext);
      head.classList.add("tap");
      head.innerHTML = `<div class="name"></div>
        <div class="price">Level <b>${mine.levelReached}</b> / ${li.maxLevel}${li.done ? " · completed" : ` · ${mine.progressToNext} / ${li.nextXp} XP`}</div>
        <div class="bar"><i style="width:${Math.round(li.ratio * 100)}%"></i></div>
        <div class="price">Tap to see every reward</div>`;
      head.querySelector(".name").textContent = pass.displayName;
      head.addEventListener("click", () => { passDetail(root, pass, mine, () => { root.classList.add("still"); overview(); }); window.scrollTo(0, 0); });
    } else head.textContent = "Battle pass not found.";
    root.append(head);

    for (const [k, label, ends] of [["daily", "Daily missions"], ["weekly", "Weekly missions", data.weeklyRefillTime]]) {
      const rows = missions.filter(({ def }) => kind(def) === k);
      if (!rows.length) continue;
      const grid = el("div", { className: "grid" });
      rows.sort((a, b) => Number(a.m.complete) - Number(b.m.complete));
      for (const { m, def } of rows) {
        const p = missionProgress(def, m);
        const card = el("div", { className: `card ${m.complete ? "done" : ""}` });
        const exp = m.expiresAt ?? ends;
        card.append(el("div", { className: "name", textContent: def?.title ?? def?.displayName ?? "Mission" }),
          el("div", { className: "price", textContent: `${m.complete ? "Completed" : `${p.done} / ${p.total}`}${def?.xpGrant ? ` · ${def.xpGrant} XP` : ""}${exp && !m.complete ? ` · ${formatCountdown((Date.parse(exp) - Date.now()) / 1000)}` : ""}` }));
        grid.append(card);
      }
      root.append(el("h2", { textContent: label }), grid);
    }
  };
  overview();
}
