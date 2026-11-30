import { getTokens } from "./riotAuth.js";

export const PLATFORM = btoa(JSON.stringify({
  platformType: "PC", platformOS: "Windows", platformOSVersion: "10.0.19042.1.256.64bit", platformChipset: "Unknown",
}));

export function riotHeaders(t) {
  return {
    Authorization: `Bearer ${t.accessToken}`,
    "X-Riot-Entitlements-JWT": t.entitlement,
    "X-Riot-ClientVersion": t.clientVersion,
    "X-Riot-ClientPlatform": PLATFORM,
    "Content-Type": "application/json",
  };
}

// Error that records which Riot endpoint failed (ids stripped), so the app can show it.
export const upstreamError = (status, path) =>
  Object.assign(new Error("upstream"), { status, where: String(path).split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "{id}") });

// GET on pd.{shard}.a.pvp.net ; "{puuid}" in the path is replaced.
export async function pd(env, accountId, path) {
  const t = await getTokens(env, accountId);
  const res = await fetch(`https://pd.${t.shard}.a.pvp.net${path.replace("{puuid}", t.puuid)}`, { headers: riotHeaders(t) });
  if (!res.ok) throw upstreamError(res.status, path);
  return res.json();
}

// Request with a body (PUT/POST) on pd.{shard}.a.pvp.net.
export async function pdSend(env, accountId, method, path, body) {
  const t = await getTokens(env, accountId);
  const res = await fetch(`https://pd.${t.shard}.a.pvp.net${path.replace("{puuid}", t.puuid)}`, {
    method, headers: riotHeaders(t), body: JSON.stringify(body),
  });
  if (!res.ok) throw upstreamError(res.status, path);
  return res.json().catch(() => ({}));
}

// Request on glz-{region}-1.{shard}.a.pvp.net (pregame/coregame). Returns {ok, status, json}.
export async function glz(env, accountId, method, path, body) {
  const t = await getTokens(env, accountId);
  const res = await fetch(`https://glz-${t.region}-1.${t.shard}.a.pvp.net${path.replace("{puuid}", t.puuid)}`, {
    method, headers: riotHeaders(t), ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
}
