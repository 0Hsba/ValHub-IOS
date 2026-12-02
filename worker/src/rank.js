import { pd } from "./riot.js";
import { namesOf } from "./players.js";
import { getMatches, computeStats, groupStats, bestAgentByMap, frequentMates } from "./matches.js";
import { updateHistory, loadHistory } from "./history.js";

export function normalizeRank(mmr, updates) {
  const l = mmr.LatestCompetitiveUpdate ?? {};
  return {
    tier: l.TierAfterUpdate ?? 0,
    rr: l.RankedRatingAfterUpdate ?? 0,
    lastChange: l.RankedRatingEarned ?? 0,
    seasons: Object.entries(mmr.QueueSkills?.competitive?.SeasonalInfoBySeasonID ?? {}).map(([id, x]) => ({ id, tier: x?.Rank ?? 0, wins: x?.NumberOfWins ?? 0, games: x?.NumberOfGames ?? 0 }))
      .filter((x) => x.games > 0).sort((a, b) => b.games - a.games),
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
  const rank = normalizeRank(mmr, upd);
  let history;
  try { history = await updateHistory(env, accountId, (await getMatches(env, accountId, 10)).matches); }
  catch { history = await loadHistory(env, accountId); }
  rank.stats = computeStats(history);
  rank.byAgent = groupStats(history, "agent");
  rank.byMap = groupStats(history, "map");
  rank.bestByMap = bestAgentByMap(history);
  rank.agentGames = history.reduce((o, m) => (m.agent ? { ...o, [m.agent]: (o[m.agent] ?? 0) + 1 } : o), {});
  rank.mates = frequentMates(history);
  if (rank.mates.length) {
    try {
      const names = await namesOf(env, accountId, rank.mates.map((m) => m.puuid));
      rank.mates = rank.mates.map((m) => ({ ...m, name: names.get(m.puuid)?.GameName ?? null, tag: names.get(m.puuid)?.TagLine ?? null }));
    } catch { /* names stay unknown */ }
  }
  rank.trend = history.slice(0, 30).reverse().map((m) => ({ at: m.at, acs: Math.round(m.pts / (m.r || 1)), kd: Math.round((m.k / Math.max(m.d, 1)) * 100) / 100, won: m.won }));
  return rank;
}
