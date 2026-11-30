import { saveAccount, listAccounts, listAccountSummaries, deleteAccount } from "./accounts.js";
import { SessionExpired, forgetTokens } from "./riotAuth.js";
import { getShop } from "./shop.js";
import { getRank } from "./rank.js";
import { getMatches, getMatchDetail, getPlayerStats } from "./matches.js";
import { getContracts } from "./contracts.js";
import { getCollection, equip } from "./collection.js";
import { getPregame, pickAgent } from "./pregame.js";

const MAX_ACCOUNTS = 5;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "X-Access-Code, Content-Type",
  "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (!env.ACCESS_CODE || request.headers.get("X-Access-Code") !== env.ACCESS_CODE) {
      return json({ error: "unauthorized" }, 401);
    }
    const url = new URL(request.url);
    try {
      let m;
      if (request.method === "PUT" && (m = url.pathname.match(/^\/session\/([\w-]{1,32})$/))) {
        const { cookies, region, shard, label } = await request.json();
        if (!cookies?.ssid) return json({ error: "bad_request" }, 400);
        const ids = await listAccounts(env);
        if (!ids.includes(m[1]) && ids.length >= MAX_ACCOUNTS) return json({ error: "too_many_accounts" }, 409);
        await saveAccount(env, m[1], { cookies, region, shard, ...(label ? { label: String(label).slice(0, 40) } : {}) });
        forgetTokens(m[1]);
        return new Response(null, { status: 204, headers: CORS });
      }
      if (request.method === "DELETE" && (m = url.pathname.match(/^\/session\/([\w-]{1,32})$/))) {
        await deleteAccount(env, m[1]);
        forgetTokens(m[1]);
        return new Response(null, { status: 204, headers: CORS });
      }
      if (request.method === "GET" && url.pathname === "/accounts") {
        return json({ accounts: await listAccountSummaries(env) });
      }
      if (request.method === "GET" && url.pathname === "/shop") {
        return json(await getShop(env, url.searchParams.get("account") ?? "main"));
      }
      if (request.method === "GET" && url.pathname === "/rank") {
        return json(await getRank(env, url.searchParams.get("account") ?? "main"));
      }
      if (request.method === "GET" && url.pathname === "/matches") {
        return json(await getMatches(env, url.searchParams.get("account") ?? "main", url.searchParams.get("n")));
      }
      if (request.method === "GET" && (m = url.pathname.match(/^\/matches\/([0-9a-f-]{36})$/i))) {
        return json(await getMatchDetail(env, url.searchParams.get("account") ?? "main", m[1]));
      }
      if (request.method === "GET" && url.pathname === "/contracts") {
        return json(await getContracts(env, url.searchParams.get("account") ?? "main"));
      }
      if (request.method === "GET" && url.pathname === "/collection") {
        return json(await getCollection(env, url.searchParams.get("account") ?? "main"));
      }
      if (request.method === "POST" && url.pathname === "/loadout/equip") {
        const edit = await request.json();
        if (typeof edit?.weaponId !== "string" || !["skin", "charm", "charmRemove"].includes(edit.kind)) return json({ error: "bad_request" }, 400);
        return json(await equip(env, url.searchParams.get("account") ?? "main", edit));
      }
      if (request.method === "GET" && (m = url.pathname.match(/^\/player-stats\/([0-9a-f-]{36})$/i))) {
        return json(await getPlayerStats(env, url.searchParams.get("account") ?? "main", m[1]));
      }
      if (request.method === "GET" && url.pathname === "/pregame") {
        return json(await getPregame(env, url.searchParams.get("account") ?? "main"));
      }
      if (request.method === "POST" && (m = url.pathname.match(/^\/pregame\/(select|lock)$/))) {
        const { matchId, agentId } = await request.json();
        return json(await pickAgent(env, url.searchParams.get("account") ?? "main", m[1], matchId, agentId));
      }
      return json({ error: "not_found" }, 404);
    } catch (e) {
      if (e instanceof SessionExpired) return json({ error: "session_expired" }, 401);
      if (e.status === 400 && ["unknown_weapon", "bad_edit", "bad_request"].includes(e.message)) return json({ error: e.message }, 400);
      return json({ error: "upstream", status: e.status ?? 500, where: e.where ?? null, detail: String(e?.message ?? e).slice(0, 120) }, 502);
    }
  },
};
