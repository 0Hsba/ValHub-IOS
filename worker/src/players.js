import { pd, pdSend } from "./riot.js";

// puuid -> { at, data }: ranks barely change, so one lookup per player every 5 minutes is enough.
const cache = new Map();
const TTL = 5 * 60 * 1000;
export const _resetPlayers = () => cache.clear();

// Rank, RR, peak rank and season win rate from an /mmr response.
export function normalizeMmr(mmr) {
  const l = mmr?.LatestCompetitiveUpdate ?? {};
  const seasons = mmr?.QueueSkills?.competitive?.SeasonalInfoBySeasonID ?? {};
  const cur = seasons[l.SeasonID] ?? null;
  const peak = Object.values(seasons).reduce((m, s) => Math.max(m, s?.Rank ?? 0), 0);
  const games = cur?.NumberOfGames ?? 0, wins = cur?.NumberOfWins ?? 0;
  return {
    tier: l.TierAfterUpdate ?? 0, rr: l.RankedRatingAfterUpdate ?? 0, peak: Math.max(peak, l.TierAfterUpdate ?? 0),
    games, wins, winRate: games ? Math.round((wins / games) * 100) : null,
  };
}

async function rankOf(env, accountId, puuid) {
  const hit = cache.get(puuid);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = normalizeMmr(await pd(env, accountId, `/mmr/v1/players/${puuid}`));
  cache.set(puuid, { at: Date.now(), data });
  return data;
}

export async function namesOf(env, accountId, puuids) {
  try {
    const list = await pdSend(env, accountId, "PUT", "/name-service/v2/players", puuids);
    return new Map((Array.isArray(list) ? list : []).map((n) => [n.Subject, n]));
  } catch { return new Map(); }
}

// raw: [{ puuid, incognito, level, ...rest }] -> same players + name, tag, rank info. Best effort per player.
export async function enrichPlayers(env, accountId, raw) {
  const names = await namesOf(env, accountId, raw.map((p) => p.puuid));
  const ranks = await Promise.allSettled(raw.map((p) => rankOf(env, accountId, p.puuid)));
  return raw.map((p, i) => {
    const n = names.get(p.puuid);
    const r = ranks[i].status === "fulfilled" ? ranks[i].value : { tier: 0, rr: 0, peak: 0, games: 0, wins: 0, winRate: null };
    return { ...p, name: !p.incognito && n?.GameName ? n.GameName : null, tag: !p.incognito && n?.GameName ? n.TagLine ?? null : null, ...r };
  });
}
