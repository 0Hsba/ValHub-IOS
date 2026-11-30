import { pd } from "./riot.js";

export function normalizeRank(mmr, updates) {
  const l = mmr.LatestCompetitiveUpdate ?? {};
  return {
    tier: l.TierAfterUpdate ?? 0,
    rr: l.RankedRatingAfterUpdate ?? 0,
    lastChange: l.RankedRatingEarned ?? 0,
    updates: (updates.Matches ?? []).map((m) => ({
      matchId: m.MatchID, mapId: m.MapID, startTime: m.MatchStartTime,
      tierBefore: m.TierBeforeUpdate, tierAfter: m.TierAfterUpdate,
      rrAfter: m.RankedRatingAfterUpdate, rrEarned: m.RankedRatingEarned,
    })),
  };
}

export async function getRank(env, accountId) {
  const [mmr, upd] = await Promise.all([
    pd(env, accountId, "/mmr/v1/players/{puuid}"),
    pd(env, accountId, "/mmr/v1/players/{puuid}/competitiveupdates?startIndex=0&endIndex=15&queue=competitive"),
  ]);
  return normalizeRank(mmr, upd);
}
