import { pd, glz, upstreamError } from "./riot.js";
import { getTokens } from "./riotAuth.js";
import { enrichPlayers } from "./players.js";

const AGENT_TYPE = "01bb38e1-da47-4e6a-9b3d-945fe4655707";
// The 5 starter agents are free and never listed in entitlements.
const STARTERS = ["9f0d8ba9-4140-b941-57d3-a7ad57c6b417", "eb93336a-449b-9c1b-0a54-a891f7921d69", "add6443a-41bd-e414-f6ad-e58d267f4e95", "569fdd95-4d10-43ab-ca70-79becc718b46", "320b2a48-4d9b-a075-30f1-1f93a9b638fa"];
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
    rawPlayers: players.map((p) => ({
      puuid: p.Subject, agentId: p.CharacterID || null, locked: p.CharacterSelectionState === "locked",
      incognito: !!p.PlayerIdentity?.Incognito, level: p.PlayerIdentity?.HideAccountLevel ? null : p.PlayerIdentity?.AccountLevel ?? null,
      isMe: p.Subject === puuid,
    })),
  };
}

// Everyone in a running game (both teams are visible there).
export function normalizeCoregame(match, puuid) {
  const players = match.Players ?? [];
  const me = players.find((p) => p.Subject === puuid);
  return {
    matchId: match.MatchID, mapId: match.MapID, myTeamId: me?.TeamID ?? null,
    rawPlayers: players.map((p) => ({
      puuid: p.Subject, teamId: p.TeamID, agentId: p.CharacterID || null, locked: true,
      incognito: !!p.PlayerIdentity?.Incognito, level: p.PlayerIdentity?.HideAccountLevel ? null : p.PlayerIdentity?.AccountLevel ?? null,
      isMe: p.Subject === puuid,
    })),
  };
}

export async function getPregame(env, accountId) {
  const t = await getTokens(env, accountId);
  const p = await glz(env, accountId, "GET", "/pregame/v1/players/{puuid}");
  if (p.status === 404) return getIngame(env, accountId, t.puuid);
  if (!p.ok) throw upstream(p.status);
  const [m, own] = await Promise.all([
    glz(env, accountId, "GET", `/pregame/v1/matches/${p.json.MatchID}`),
    pd(env, accountId, `/store/v1/entitlements/{puuid}/${AGENT_TYPE}`),
  ]);
  if (!m.ok) throw upstream(m.status);
  const { rawPlayers, ...rest } = normalizePregame(m.json, t.puuid, [...new Set([...STARTERS, ...(own.Entitlements ?? []).map((e) => e.ItemID)])]);
  return { state: "select", ...rest, players: await enrichPlayers(env, accountId, rawPlayers) };
}

async function getIngame(env, accountId, puuid) {
  const c = await glz(env, accountId, "GET", "/core-game/v1/players/{puuid}");
  if (!c.ok || !c.json.MatchID) return { state: "idle" };
  const m = await glz(env, accountId, "GET", `/core-game/v1/matches/${c.json.MatchID}`);
  if (!m.ok) return { state: "idle" };
  const { rawPlayers, ...rest } = normalizeCoregame(m.json, puuid);
  return { state: "ingame", ...rest, players: await enrichPlayers(env, accountId, rawPlayers) };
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
