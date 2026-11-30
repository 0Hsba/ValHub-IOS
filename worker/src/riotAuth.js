import { getAccount, saveAccount } from "./accounts.js";

export class SessionExpired extends Error {
  constructor() { super("session_expired"); this.name = "SessionExpired"; }
}

const AUTHORIZE =
  "https://auth.riotgames.com/authorize?redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in" +
  "&client_id=play-valorant-web-prod&response_type=token%20id_token&scope=account%20openid&nonce=1";

const tokenCache = new Map(); // accountId -> { tokens, expiresAt }
const inflight = new Map(); // accountId -> Promise (one refresh at a time per account)
let versionCache = null;

export function forgetTokens(accountId) { tokenCache.delete(accountId); inflight.delete(accountId); }
export function _resetCaches() { tokenCache.clear(); inflight.clear(); versionCache = null; }

export function parseTokenFromRedirect(location) {
  const frag = String(location ?? "").split("#")[1] ?? "";
  const p = new URLSearchParams(frag);
  const accessToken = p.get("access_token");
  if (!accessToken) throw new SessionExpired();
  return { accessToken, expiresIn: Number(p.get("expires_in") ?? 3600) };
}

const cookieHeader = (c) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join("; ");

function mergeSetCookies(cookies, res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  const out = { ...cookies };
  for (const sc of list) {
    const [pair] = sc.split(";");
    const i = pair.indexOf("=");
    if (i > 0) out[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return out;
}

async function clientVersion() {
  if (versionCache) return versionCache;
  const r = await fetch("https://valorant-api.com/v1/version");
  versionCache = (await r.json()).data.riotClientVersion;
  return versionCache;
}

export async function getTokens(env, accountId) {
  const acc = await getAccount(env, accountId);
  if (!acc) throw new SessionExpired();
  const clientVer = await clientVersion();
  const base = { region: acc.region, shard: acc.shard, clientVersion: clientVer };

  const hit = tokenCache.get(accountId);
  if (hit && hit.expiresAt - 60_000 > Date.now()) return { ...hit.tokens, ...base };

  // Parallel requests (e.g. /collection fires 4 at once) must share ONE refresh:
  // concurrent refreshes with the same ssid cookie can invalidate each other.
  let p = inflight.get(accountId);
  if (!p) {
    p = refresh(env, accountId, acc).finally(() => inflight.delete(accountId));
    inflight.set(accountId, p);
  }
  return { ...(await p), ...base };
}

async function refresh(env, accountId, acc) {
  const res = await fetch(AUTHORIZE, {
    redirect: "manual",
    headers: { Cookie: cookieHeader(acc.cookies), "User-Agent": "RiotClient/ValHubPerso" },
  });
  const { accessToken, expiresIn } = parseTokenFromRedirect(res.headers.get("location"));

  const newCookies = mergeSetCookies(acc.cookies, res);
  await saveAccount(env, accountId, { ...acc, cookies: newCookies });

  const auth = { Authorization: `Bearer ${accessToken}` };
  const ent = await fetch("https://entitlements.auth.riotgames.com/api/token/v1", {
    method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "{}",
  });
  if (!ent.ok) throw new SessionExpired();
  const entitlement = (await ent.json()).entitlements_token;

  const ui = await fetch("https://auth.riotgames.com/userinfo", { headers: auth });
  if (!ui.ok) throw new SessionExpired();
  const puuid = (await ui.json()).sub;

  const tokens = { accessToken, entitlement, puuid };
  tokenCache.set(accountId, { tokens, expiresAt: Date.now() + expiresIn * 1000 });
  return tokens;
}
