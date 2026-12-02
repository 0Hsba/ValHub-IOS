import { saveAccount, listAccounts, listAccountSummaries, deleteAccount } from "./accounts.js";
import { SessionExpired, forgetTokens } from "./riotAuth.js";
import { getShop } from "./shop.js";
import { getRank } from "./rank.js";
import { loadHistory, loadShopHistory } from "./history.js";
import { getPrices } from "./prices.js";
import { getMatches, getMatchDetail, getPlayerStats } from "./matches.js";
import { getContracts } from "./contracts.js";
import { getCollection, equip } from "./collection.js";
import { getPregame, pickAgent } from "./pregame.js";

const MAX_ACCOUNTS = 5;
const REGIONS = ["eu", "na", "ap", "kr", "latam", "br"];
const SHARDS = ["eu", "na", "ap", "kr"];
const ACCOUNT_ID = /^[\w-]{1,32}$/;
// Only the app's own page may call the Worker from a browser. Other callers (curl, tools) are not browsers and still need the code.
const ORIGINS = ["https://0hsba.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const baseHeaders = {
  "Access-Control-Allow-Headers": "X-Access-Code, Content-Type",
  "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  Vary: "Origin",
};
const corsFor = (request) => {
  const o = request.headers.get("Origin");
  return ORIGINS.includes(o) ? { ...baseHeaders, "Access-Control-Allow-Origin": o } : baseHeaders;
};
const jsonWith = (cors, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Constant-time comparison so the code cannot be guessed from response timing.
export function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a ?? "")), y = new TextEncoder().encode(String(b ?? ""));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

// Best-effort brute-force brake (per Worker instance): 10 wrong codes in 10 minutes from one address -> 429.
const fails = new Map();
const WINDOW = 10 * 60_000, MAX_FAILS = 10;
export function _resetFails() { fails.clear(); }
function blocked(ip) {
  const f = fails.get(ip);
  return !!f && Date.now() - f.since < WINDOW && f.n >= MAX_FAILS;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.since >= WINDOW) fails.set(ip, { n: 1, since: Date.now() });
  else f.n++;
  if (fails.size > 500) for (const [k, v] of fails) if (Date.now() - v.since >= WINDOW) fails.delete(k);
}

const badBody = () => Object.assign(new Error("bad_request"), { status: 400 });
async function body(request) {
  try { const b = await request.json(); if (b && typeof b === "object") return b; } catch { /* fall through */ }
  throw badBody();
}

export default {
  async fetch(request, env) {
    const cors = corsFor(request);
    const json = (b, status = 200) => jsonWith(cors, b, status);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const ip = request.headers.get("CF-Connecting-IP") ?? "?";
    if (blocked(ip)) return json({ error: "too_many_attempts" }, 429);
    if (!env.ACCESS_CODE || !safeEqual(request.headers.get("X-Access-Code"), env.ACCESS_CODE)) {
      noteFail(ip);
      return json({ error: "unauthorized" }, 401);
    }
    const url = new URL(request.url);
    const account = url.searchParams.get("account") ?? "main";
    if (!ACCOUNT_ID.test(account)) return json({ error: "bad_request" }, 400);
    try {
      let m;
      if (request.method === "PUT" && (m = url.pathname.match(/^\/session\/([\w-]{1,32})$/))) {
        const { cookies, region, shard, label } = await body(request);
        const okCookies = cookies && typeof cookies === "object" && !Array.isArray(cookies) && Object.keys(cookies).length <= 20
          && Object.entries(cookies).every(([k, v]) => /^[\w.-]{1,64}$/.test(k) && typeof v === "string" && v.length <= 4096 && !/[\r\n;]/.test(v));
        if (!okCookies || !cookies.ssid) return json({ error: "bad_request" }, 400);
        if (!REGIONS.includes(region) || !SHARDS.includes(shard)) return json({ error: "bad_region" }, 400);
        const ids = await listAccounts(env);
        if (!ids.includes(m[1]) && ids.length >= MAX_ACCOUNTS) return json({ error: "too_many_accounts" }, 409);
        await saveAccount(env, m[1], { cookies, region, shard, ...(label ? { label: String(label).slice(0, 40) } : {}) });
        forgetTokens(m[1]);
        return new Response(null, { status: 204, headers: cors });
      }
      if (request.method === "DELETE" && (m = url.pathname.match(/^\/session\/([\w-]{1,32})$/))) {
        await deleteAccount(env, m[1]);
        forgetTokens(m[1]);
        return new Response(null, { status: 204, headers: cors });
      }
      if (request.method === "GET" && url.pathname === "/accounts") {
        return json({ accounts: await listAccountSummaries(env) });
      }
      if (request.method === "GET" && url.pathname === "/shop") {
        return json(await getShop(env, account));
      }
      if (request.method === "GET" && url.pathname === "/rank") {
        return json(await getRank(env, account));
      }
      if (request.method === "GET" && url.pathname === "/matches") {
        return json(await getMatches(env, account, url.searchParams.get("n"), url.searchParams.get("queue") ?? "competitive"));
      }
      if (request.method === "GET" && (m = url.pathname.match(/^\/matches\/([0-9a-f-]{36})$/i))) {
        return json(await getMatchDetail(env, account, m[1]));
      }
      if (request.method === "GET" && url.pathname === "/contracts") {
        return json(await getContracts(env, account));
      }
      if (request.method === "GET" && url.pathname === "/collection") {
        return json(await getCollection(env, account));
      }
      if (request.method === "POST" && url.pathname === "/loadout/equip") {
        const edit = await body(request);
        const okEdit = edit?.kind === "preset" ? Array.isArray(edit.guns) && edit.guns.length <= 30 : typeof edit?.weaponId === "string" && ["skin", "charm", "charmRemove"].includes(edit?.kind);
        if (!okEdit) return json({ error: "bad_request" }, 400);
        return json(await equip(env, account, edit));
      }
      if (request.method === "GET" && (m = url.pathname.match(/^\/player-stats\/([0-9a-f-]{36})$/i))) {
        return json(await getPlayerStats(env, account, m[1]));
      }
      if (request.method === "GET" && url.pathname === "/prices") {
        return json(await getPrices(env, account));
      }
      if (request.method === "GET" && url.pathname === "/shop-history") {
        return json({ days: await loadShopHistory(env, account) });
      }
      if (request.method === "GET" && url.pathname === "/history") {
        return json({ history: await loadHistory(env, account) });
      }
      if (request.method === "GET" && url.pathname === "/pregame") {
        return json(await getPregame(env, account));
      }
      if (request.method === "POST" && (m = url.pathname.match(/^\/pregame\/(select|lock)$/))) {
        const { matchId, agentId } = await body(request);
        return json(await pickAgent(env, account, m[1], matchId, agentId));
      }
      return json({ error: "not_found" }, 404);
    } catch (e) {
      if (e instanceof SessionExpired) return json({ error: "session_expired" }, 401);
      if (e.status === 400 && ["unknown_weapon", "bad_edit", "bad_request"].includes(e.message)) return json({ error: e.message }, 400);
      return json({ error: "upstream", status: e.status ?? 500, where: e.where ?? null, detail: String(e?.message ?? e).slice(0, 120) }, 502);
    }
  },
};
