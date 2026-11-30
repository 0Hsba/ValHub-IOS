import { pd, glz, upstreamError } from "./riot.js";
import { getTokens } from "./riotAuth.js";

const AGENT_TYPE = "01bb38e6-da50-4e15-a8f8-a1ef7ff7e3c4";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const upstream = (status, where = "/pregame") => upstreamError(status, where);

export function normalizePregame(match, puuid, owned) {
  const players = match.AllyTeam?.Players ?? [];
  const me = players.find((p) => p.Subject === puuid);
  return {
    matchId: match.ID,
    mapId: match.MapID,
    phase: match.PregameState ?? "",
    myAgent: me?.CharacterID || null,
    locked: me?.CharacterSelectionState === "locked",
    allies: players.filter((p) => p.Subject !== puuid).map((p) => ({ agentId: p.CharacterID || null, locked: p.CharacterSelectionState === "locked" })),
    owned,
  };
}

export async function getPregame(env, accountId) {
  const t = await getTokens(env, accountId);
  const p = await glz(env, accountId, "GET", "/pregame/v1/players/{puuid}");
  if (p.status === 404) return { state: "idle" };
  if (!p.ok) throw upstream(p.status);
  const [m, own] = await Promise.all([
    glz(env, accountId, "GET", `/pregame/v1/matches/${p.json.MatchID}`),
    pd(env, accountId, `/store/v1/entitlements/{puuid}/${AGENT_TYPE}`),
  ]);
  if (!m.ok) throw upstream(m.status);
  return { state: "select", ...normalizePregame(m.json, t.puuid, (own.Entitlements ?? []).map((e) => e.ItemID)) };
}

// action : "select" | "lock"
export async function pickAgent(env, accountId, action, matchId, agentId) {
  if (!["select", "lock"].includes(action) || !UUID.test(String(matchId)) || !UUID.test(String(agentId))) {
    throw Object.assign(new Error("bad_request"), { status: 400 });
  }
  const r = await glz(env, accountId, "POST", `/pregame/v1/matches/${matchId}/${action}/${agentId}`);
  if (!r.ok) throw upstream(r.status);
  return { ok: true };
}
