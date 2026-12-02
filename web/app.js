import {
  getShop, getRank, getMatches, getPrices, getMatchDetail, getContracts, getCollection, equip, getPregame, pickAgent, getAccounts,
  getAccessCode, setAccessCode, getAccountId, setAccountId, ApiError,
} from "./api.js";
import { renderShop, formatCountdown } from "./shop-view.js";
import { renderRank } from "./rank-view.js";
import { renderMatches } from "./matches-view.js";
import { renderPass } from "./pass-view.js";
import { renderCollection } from "./collection-view.js";
import { renderAgent } from "./agent-view.js";
import { withCache } from "./cache.js";
import { renderToday } from "./today-view.js";
import { applyTheme } from "./prefs.js";
applyTheme();

const root = document.getElementById("app");
const state = { section: "today", tab: "daily", shop: null, fetchedAt: 0, offline: false, accounts: [] };
let reloading = false;
let poll = null;

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

const hhmm = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const title = () => el("h1", { innerHTML: '<i class="mark"></i>ValHub' });
const notice = (text) => el("div", { className: "notice", textContent: text });
const cached = (key, fn) => withCache(`cache:${getAccountId()}:${key}`, fn);

const QUEUE_TABS = [["competitive", "Ranked"], ["unrated", "Unrated"], ["swiftplay", "Swiftplay"], ["spikerush", "Spike Rush"], ["deathmatch", "Deathmatch"]];
const NAV = [
  ["today", "Today", '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>'],
  ["shop", "Shop", '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8a3 3 0 016 0"/>'],
  ["rank", "Rank", '<path d="M6 14l6-6 6 6"/><path d="M6 20l6-6 6 6"/>'],
  ["matches", "Matches", '<path d="M4 6h16M4 12h16M4 18h10"/>'],
  ["pass", "Pass", '<path d="M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.5-4.9 2.5.9-5.5-4-3.9 5.6-.8z"/>'],
  ["skins", "Skins", '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>'],
  ["agent", "Agent", '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'],
];
const navEl = document.getElementById("nav");
navEl.replaceChildren(...NAV.map(([k, label, icon]) => {
  const b = el("button", { onclick: () => go(k) });
  b.dataset.k = k;
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${label}</span>`;
  return b;
}));
function setNav(section) {
  navEl.style.setProperty("--i", NAV.findIndex(([k]) => k === section));
  for (const b of navEl.children) {
    const on = b.dataset.k === section;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
}
const topbar = () => el("header", { className: "top" }, title(), el("div", { className: "pv-row", style: "flex-wrap:nowrap" }, accountPicker(), el("button", { className: "refresh", textContent: "↻", ariaLabel: "Refresh", onclick: () => go(state.section) })));

function showCodeScreen(msg) {
  document.body.classList.add("auth");
  const input = el("input", { type: "password", placeholder: "Access code", autocomplete: "off" });
  const form = el("form", {}, input, el("button", { className: "primary", textContent: "Enter" }));
  form.addEventListener("submit", (e) => { e.preventDefault(); setAccessCode(input.value.trim()); start(); });
  root.replaceChildren(el("div", { className: "login" }, title(), ...(msg ? [notice(msg)] : []), form));
}

function showError(e, retry) {
  if (e instanceof ApiError && e.code === "unauthorized") return showCodeScreen("Wrong access code.");
  root.replaceChildren(topbar(), notice(errorText(e)), el("button", { className: "primary", textContent: "Reload", onclick: retry }));
}

// Say what actually went wrong instead of one generic message.
function errorText(e) {
  if (e instanceof ApiError && e.code === "session_expired") return "Riot session expired. Run login.cmd on your PC again, then reload.";
  if (e instanceof ApiError && e.code === "upstream") {
    return `Riot returned an error (HTTP ${e.info?.status ?? "?"}${e.info?.where ? ` on ${e.info.where}` : ""}${e.info?.detail && e.info.detail !== "upstream" ? `: ${e.info.detail}` : ""}).`;
  }
  if (e instanceof ApiError) return `Server error (${e.status} ${e.code}).`;
  return `Can't reach the server (${e?.message ?? "network error"}).`;
}

function accountPicker() {
  if (state.accounts.length < 2) return el("span");
  const sel = el("select", { className: "acct", onchange: () => { setAccountId(sel.value); state.shop = null; go(state.section); } },
    ...state.accounts.map((a) => el("option", { value: a.id, textContent: a.label, selected: a.id === getAccountId() })));
  return sel;
}

function shell(...content) {
  const parts = [topbar()];
  if (state.offline) parts.push(notice(`Offline, showing data from ${hhmm(state.fetchedAt)}`));
  root.replaceChildren(...parts, ...content);
}

function currentEnds() {
  const s = state.shop;
  return state.tab === "accessories" ? s.accessoriesEndInSeconds
    : state.tab === "night" ? s.nightMarketEndsInSeconds
    : state.tab === "bundles" ? Math.max(...s.bundles.map((b) => b.endsInSeconds), 0) : s.dailyEndsInSeconds;
}

const HERO = { daily: "Shop refreshes in", bundles: "Featured bundle ends in", night: "Night market ends in", accessories: "Accessory shop refreshes in", wishlist: "Shop refreshes in", history: "Shop refreshes in" };

function shopView() {
  const s = state.shop;
  const tabs = [["daily", "Daily"], ["bundles", "Bundles"], ...(s.nightMarket ? [["night", "Night"]] : []), ["accessories", "Accessories"], ["wishlist", "Wishlist"], ["history", "History"]];
  if (!tabs.some(([k]) => k === state.tab)) state.tab = "daily";
  const idx = () => tabs.findIndex(([k]) => k === state.tab);
  const body = el("div");
  const bar = el("div", { className: "seg" }, ...tabs.map(([k, label]) =>
    el("button", { textContent: label, onclick: () => { state.tab = k; sync(); } })));
  bar.style.setProperty("--n", tabs.length);
  const hero = el("div", { className: "hero" },
    el("span", { className: "hero-label", id: "hero-label" }),
    el("span", { className: "hero-time", id: "timer" }),
    el("div", { className: "hero-bar", id: "hero-bar" }, el("i", { id: "hero-fill" })));
  function sync() {
    bar.style.setProperty("--i", idx());
    [...bar.children].forEach((b, i) => b.classList.toggle("on", i === idx()));
    renderShop(body, s, state.tab);
    tick();
  }
  shell(hero, bar, body);
  sync();
}

function tick() {
  const t = document.getElementById("timer");
  if (state.section !== "shop" || !state.shop || !t) return;
  const left = currentEnds() - (Date.now() - state.fetchedAt) / 1000;
  t.textContent = formatCountdown(left);
  document.getElementById("hero-label").textContent = HERO[state.tab];
  document.getElementById("hero-bar").hidden = state.tab !== "daily";
  document.getElementById("hero-fill").style.width = `${Math.max(0, Math.min(100, (left / 86400) * 100))}%`;
  if (left <= 0 && !reloading && !state.offline) { reloading = true; go("shop").finally(() => { reloading = false; }); }
}
setInterval(tick, 1000);

// Read-only sections: show the last data if the network is down.
async function readOnly(key, fetcher, render) {
  state.offline = false;
  shell(notice("Loading…"));
  const r = await cached(key, fetcher);
  state.offline = r.offline; state.fetchedAt = r.at;
  const body = el("div"); shell(body); await render(body, r.data);
}

async function go(section) {
  clearInterval(poll);
  state.section = section;
  setNav(section);
  if (!getAccessCode()) return showCodeScreen();
  document.body.classList.remove("auth");
  try {
    if (section === "shop") {
      const r = await cached("shop", getShop);
      state.shop = r.data; state.fetchedAt = r.at; state.offline = r.offline;
      shopView();
    } else if (section === "today") {
      state.offline = false;
      shell(notice("Loading…"));
      const [rank, matches, shop] = await Promise.all([cached("rank", getRank), cached("matches", getMatches), cached("shop", getShop)].map((p) => p.then((r) => r.data).catch(() => null)));
      const body = el("div"); shell(body); await renderToday(body, { rank, matches, shop, accounts: state.accounts, currentId: getAccountId(), loadRank: (id) => getRank(id) });
    } else if (section === "rank") await readOnly("rank", getRank, renderRank);
    else if (section === "matches") {
      const q = state.queue ?? "competitive";
      await readOnly(`matches:${q}`, () => getMatches(getAccountId(), 10, q), (body, data) => {
        const chips = el("div", { className: "pv-row", style: "margin-bottom:10px" }, ...QUEUE_TABS.map(([k, t]) =>
          el("button", { className: `pv-chip ${q === k ? "on" : ""}`, textContent: t, onclick: () => { state.queue = k; go("matches"); } })));
        const list = el("div");
        body.append(chips, list);
        return renderMatches(list, data, (id) => cached(`match:${id}`, () => getMatchDetail(id)).then((r) => r.data));
      });
    }
    else if (section === "pass") await readOnly("pass", getContracts, renderPass);
    else if (section === "skins") {
      state.offline = false;
      shell(notice("Loading…"));
      const [data, prices] = await Promise.all([getCollection(), getPrices().then((r) => r.prices).catch(() => null)]);
      data.prices = prices;
      const body = el("div"); shell(body); await renderCollection(body, data, equip);
    } else if (section === "agent") {
      state.offline = false;
      const body = el("div"); shell(body);
      let sig = "";
      const hints = await cached("rank", getRank).then((r) => r.data).catch(() => null);
      const refresh = async () => {
        if (state.section !== "agent") return;
        try {
          const st = await getPregame();
          const s = JSON.stringify(st);
          if (s !== sig) { sig = s; await renderAgent(body, st, act, hints); }
        } catch (e) { clearInterval(poll); showError(e, () => go("agent")); }
      };
      const act = async (action, agentId, matchId) => {
        try { await pickAgent(action, matchId, agentId); } catch { alert("Riot refused the action."); }
        sig = ""; await refresh();
      };
      await refresh();
      poll = setInterval(refresh, 2500);
    }
  } catch (e) {
    showError(e, () => go(section));
  }
}

async function start() {
  if (!getAccessCode()) return showCodeScreen();
  try {
    const r = await withCache("cache:accounts", getAccounts);
    state.accounts = r.data;
    if (state.accounts.length && !state.accounts.some((a) => a.id === getAccountId())) setAccountId(state.accounts[0].id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return showCodeScreen("Wrong access code.");
  }
  go("today");
}
start();
