import { getWishlist, isWished } from "./wishlist.js";
import { findSkin } from "./preview.js";
import { resolveTier, resolveMap, resolveAgent, getTiers } from "./assets.js";
import { getGoal, setGoal, winsToday, gamesToday, THEMES, getTheme, setTheme, isStreamer, setStreamer, getTargetTier, setTargetTier, getHidden, toggleHidden, exportSettings, importSettings, isLight, setLight, applyTheme, getPurchases, addPurchase, removePurchase, totalSpent } from "./prefs.js";

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const sign = (n) => (n > 0 ? `+${n}` : n < 0 ? `-${Math.abs(n)}` : "±0");

// RR won or lost today, from the competitive updates (startTime in ms).
export function rrToday(updates, now = Date.now()) {
  const d = new Date(now).toDateString();
  return updates.filter((u) => new Date(u.startTime).toDateString() === d).reduce((a, u) => a + (u.rrEarned ?? 0), 0);
}
// Warns when the last 3 games were losses of RR and you are close to dropping a rank.
export function rankInDanger(rank) {
  const u = rank.updates.slice(0, 3);
  return rank.tier > 0 && u.length === 3 && u.every((x) => x.rrEarned < 0) && rank.rr <= 25;
}

// Last 7 days from the kept trend and RR updates.
export function weekRecap(rank, now = Date.now()) {
  const from = now - 7 * 86400000;
  const games = (rank.trend ?? []).filter((t) => t.at >= from);
  if (!games.length) return null;
  const wins = games.filter((t) => t.won === true).length;
  const avg = (f) => games.reduce((a, t) => a + f(t), 0) / games.length;
  return {
    games: games.length, wins, winRate: Math.round((wins / games.length) * 100),
    acs: Math.round(avg((t) => t.acs)), kd: Math.round(avg((t) => t.kd) * 100) / 100,
    rr: rank.updates.filter((u) => u.startTime >= from).reduce((a, u) => a + (u.rrEarned ?? 0), 0),
  };
}

// RR still needed to reach a target tier, and a rough number of wins at your average RR per win.
export function toTarget(rank, target) {
  if (!target || !rank.tier || target <= rank.tier) return null;
  const need = (target - rank.tier) * 100 - rank.rr;
  const gains = rank.updates.filter((u) => u.rrEarned > 0).map((u) => u.rrEarned);
  const perWin = gains.length ? gains.reduce((a, b) => a + b, 0) / gains.length : 0;
  return { need, wins: perWin ? Math.ceil(need / perWin) : null, perWin: Math.round(perWin) };
}

// { rank, matches, shop } -> the "Today" home screen. Any of them may be null (offline/failed).
export async function renderToday(root, { rank, matches, shop, accounts = [], currentId = "", loadRank = null }) {
  const all = [];
  const hidden = getHidden();
  // Each home card has a key so it can be hidden in "Customize home".
  const out = { push: (...n) => all.push({ key: out.key, nodes: n }), key: "rank" };
  const at = (key) => { out.key = key; };
  at("rank");
  if (rank) {
    const name = el("div", { className: "name" }), icon = el("img", { alt: "", className: "rank-icon big" });
    resolveTier(rank.tier).then((t) => { name.textContent = rank.tier ? `${t.name} · ${rank.rr} RR` : "Unranked"; if (t.icon) icon.src = t.icon; else icon.hidden = true; });
    const net = rrToday(rank.updates);
    out.push(el("div", { className: "card rank-hero" }, icon, el("div", {}, name,
      el("div", { className: `price ${net < 0 ? "neg" : "pct"}`, textContent: `${sign(net)} RR today` }))));
    at("alerts");
    if (rankInDanger(rank)) out.push(el("div", { className: "notice", textContent: `Rank in danger: 3 RR losses in a row and you're at ${rank.rr} RR. A break might be smart.` }));
  }
  at("alerts");
  if (shop) {
    for (const [label, secs] of [["The featured bundle", Math.max(...(shop.bundles ?? []).map((b) => b.endsInSeconds), 0)], ["The Night Market", shop.nightMarketEndsInSeconds ?? 0]]) {
      const left = secs - (Date.now() - (shop.fetchedAt ?? Date.now())) / 1000;
      if (left > 0 && left < 86400) out.push(el("div", { className: "notice", textContent: `${label} ends in ${Math.max(1, Math.round(left / 3600))} h.` }));
    }
    const ids = [...shop.daily, ...(shop.nightMarket ?? [])].map((o) => o.offerId);
    let hits = 0;
    if (getWishlist().length) for (const id of ids) { const h = await findSkin(id); if (h && isWished(h.skin.uuid)) hits++; }
    at("wish");
    out.push(el("div", { className: `notice ${hits ? "good" : ""}`, textContent: hits ? `★ ${hits} wishlist skin${hits > 1 ? "s are" : " is"} in the shop right now!` : "Nothing from your wishlist in the shop today." }));
  }
  at("goal");
  if (matches) {
    const list = matches.matches ?? [];
    const wins = winsToday(list), games = gamesToday(list);
    const goal = getGoal();
    const line = el("div", { className: "price" });
    const bar = el("div", { className: "bar" }, el("i", {}));
    const paint = () => {
      const g = getGoal();
      line.textContent = `${wins} win${wins === 1 ? "" : "s"} · ${games} game${games === 1 ? "" : "s"} today` + (g ? ` · goal ${g}${wins >= g ? " ✓ reached!" : ""}` : " · no goal set");
      bar.firstChild.style.width = g ? `${Math.min(100, (wins / g) * 100)}%` : "0%";
      bar.hidden = !g;
    };
    const minus = el("button", { className: "pv-chip", textContent: "−", onclick: () => { setGoal(getGoal() - 1); paint(); }, ariaLabel: "Lower goal" });
    const plus = el("button", { className: "pv-chip", textContent: "+", onclick: () => { setGoal(getGoal() + 1); paint(); }, ariaLabel: "Raise goal" });
    paint();
    out.push(el("h2", { textContent: "Session goal (wins today)" }), el("div", { className: "card" }, line, bar, el("div", { className: "pv-row", style: "margin-top:8px" }, minus, plus)));
  }
  at("best");
  if (rank?.bestByMap?.length) {
    const rows = el("div", { className: "grid" });
    for (const b of rank.bestByMap) {
      const m = el("span", { className: "name" }), a = el("span", { className: "price" });
      resolveMap(b.map).then((x) => { m.textContent = x.name; });
      resolveAgent(b.agent).then((x) => { a.textContent = `${x.name} · ${b.winRate}% WR in ${b.games} games · K/D ${b.kd}`; });
      rows.append(el("div", { className: "card" }, m, a));
    }
    out.push(el("h2", { textContent: "Your best agent per map" }), rows);
  }
  at("week");
  if (rank) {
    const wk = weekRecap(rank);
    if (wk) out.push(el("h2", { textContent: "Last 7 days" }), el("div", { className: "card" },
      el("div", { className: "name", textContent: `${wk.wins}W – ${wk.games - wk.wins}L · ${wk.winRate}% WR` }),
      el("div", { className: "price", textContent: `ACS ${wk.acs} · K/D ${wk.kd} · ${sign(wk.rr)} RR` })));
    at("rankgoal");
    if (rank.tier) {
      const sel = el("select", { className: "search", style: "width:auto" }, el("option", { value: "0", textContent: "No target" }));
      getTiers().then((t) => { for (const id of Object.keys(t).map(Number).filter((n) => n > rank.tier && n >= 3).sort((a, b) => a - b)) sel.append(el("option", { value: String(id), textContent: t[id].name })); sel.value = String(getTargetTier()); });
      const info = el("div", { className: "price" });
      const paint = () => {
        const r = toTarget(rank, getTargetTier());
        info.textContent = r ? `${Math.max(r.need, 0)} RR to go${r.wins ? ` · about ${r.wins} win${r.wins > 1 ? "s" : ""} at your average of +${r.perWin} RR per win` : ""}` : "Pick a rank above yours to see how far it is.";
      };
      sel.onchange = () => { setTargetTier(sel.value); paint(); };
      paint();
      out.push(el("h2", { textContent: "Rank goal" }), el("div", { className: "card" }, sel, info));
    }
  }
  at("spending");
  {
    const list = getPurchases();
    const box = el("div", { className: "card" }, el("div", { className: "name", textContent: `${totalSpent(list).toLocaleString("en-US")} VP noted so far` }));
    list.slice(-5).reverse().forEach((p) => {
      const i = list.indexOf(p);
      box.append(el("div", { className: "row" }, el("span", { className: "price", textContent: `${p.day} · ${p.label || "purchase"}` }),
        el("span", { className: "price" }, `${p.vp} VP `, el("button", { className: "pv-chip", textContent: "✕", ariaLabel: "Remove", onclick: () => { removePurchase(i); redraw(); } }))));
    });
    box.append(el("div", { className: "pv-row", style: "margin-top:8px" }, el("button", { className: "pv-chip", textContent: "Note a purchase", onclick: () => {
      const vp = prompt("How many VP did you spend?"); if (!vp) return;
      if (!addPurchase(vp, prompt("What for? (optional)") ?? "")) { alert("Enter a number of VP."); return; }
      redraw();
    } })));
    out.push(el("h2", { textContent: "Spending log (kept on this phone)" }), box);
  }
  at("accounts");
  if (loadRank && accounts.length > 1) {
    const box = el("div", { className: "grid" });
    for (const a of accounts) {
      const line = el("span", { className: "price", textContent: "…" });
      const card = el("div", { className: "card" }, el("span", { className: "name", textContent: a.label + (a.id === currentId ? " (this one)" : "") }), line);
      const show = async (r) => {
        const t = await resolveTier(r.tier);
        line.textContent = `${r.tier ? `${t.name} · ${r.rr} RR` : "Unranked"}${r.stats ? ` · K/D ${r.stats.kd} · HS ${r.stats.hs}% · ${r.stats.winRate}% WR (${r.stats.games} games)` : ""}`;
      };
      if (a.id === currentId && rank) show(rank); else loadRank(a.id).then(show).catch(() => { line.textContent = "Couldn't load this account (session expired?)"; });
      box.append(card);
    }
    out.push(el("h2", { textContent: "Your accounts side by side" }), box);
  }
  at("settings");
  out.push(el("h2", { textContent: "Streamer mode" }), el("div", { className: "pv-row" }, el("button", { className: `pv-chip ${isStreamer() ? "on" : ""}`, textContent: isStreamer() ? "On: names hidden" : "Off: names shown",
    onclick: () => { setStreamer(!isStreamer()); renderToday(root, { rank, matches, shop }); } })));
  const sw = el("div", { className: "pv-row" }, ...Object.entries(THEMES).map(([k, hex]) =>
    el("button", { className: `theme-dot ${getTheme() === k ? "on" : ""}`, style: `background:${hex}`, ariaLabel: `Accent ${k}`, onclick: () => { setTheme(k); renderToday(root, { rank, matches, shop }); } })));
  out.push(el("h2", { textContent: "Accent color" }), sw,
    el("div", { className: "pv-row", style: "margin-top:10px" }, el("button", { className: `pv-chip ${isLight() ? "on" : ""}`, textContent: isLight() ? "Light theme: on" : "Light theme: off", onclick: () => { setLight(!isLight()); redraw(); } })));
  const labels = { rank: "Rank card", alerts: "Alerts", wish: "Wishlist alert", goal: "Session goal", best: "Best agent per map", week: "Last 7 days", rankgoal: "Rank goal", accounts: "Accounts", spending: "Spending log" };
  const redraw = () => renderToday(root, { rank, matches, shop, accounts, currentId, loadRank });
  const custom = el("div", { className: "pv-row" }, ...Object.entries(labels).map(([k, t]) =>
    el("button", { className: `pv-chip ${hidden.includes(k) ? "" : "on"}`, textContent: `${hidden.includes(k) ? "Show" : "Hide"} ${t}`, onclick: () => { toggleHidden(k); redraw(); } })));
  const file = el("input", { type: "file", accept: "application/json,.json", hidden: true });
  file.onchange = async () => {
    const n = importSettings(await file.files[0].text());
    alert(n ? `Restored ${n} setting${n > 1 ? "s" : ""}.` : "This file is not a ValHub backup.");
    if (n) { const { applyTheme } = await import("./prefs.js"); applyTheme(); redraw(); }
  };
  const backup = el("div", { className: "pv-row" },
    el("button", { className: "pv-chip", textContent: "Save a backup", onclick: async () => {
      const f = new File([exportSettings()], "valhub-backup.json", { type: "application/json" });
      if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch { /* cancelled */ } return; }
      Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: "valhub-backup.json" }).click();
    } }),
    el("button", { className: "pv-chip", textContent: "Restore a backup", onclick: () => file.click() }), file);
  root.replaceChildren(...all.filter((e) => !hidden.includes(e.key)).flatMap((e) => e.nodes),
    el("h2", { textContent: "Customize home" }), custom, el("h2", { textContent: "Backup (wishlist, notes, goals, settings)" }), backup);
}
