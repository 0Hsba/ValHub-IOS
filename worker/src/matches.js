import { pd, pdSend } from "./riot.js";
import { getTokens } from "./riotAuth.js";

export function normalizeMatch(d, puuid) {
  const me = (d.players ?? []).find((p) => p.subject === puuid);
  if (!me) return null;
  const mine = (d.teams ?? []).find((t) => t.teamId === me.teamId);
  const other = (d.teams ?? []).find((t) => t.teamId !== me.teamId);
  const rounds = (d.roundResults ?? []).map((r) => {
    const ps = (r.playerStats ?? []).find((s) => s.subject === puuid);
    return {
      n: r.roundNum + 1,
      won: r.winningTeam === me.teamId,
      kills: ps?.kills?.length ?? 0,
      damage: (ps?.damage ?? []).reduce((a, x) => a + (x.damage ?? 0), 0),
    };
  });
  let head = 0, body = 0, leg = 0, firstKills = 0;
  for (const r of d.roundResults ?? []) {
    for (const x of (r.playerStats ?? []).find((s) => s.subject === puuid)?.damage ?? []) {
      head += x.headshots ?? 0; body += x.bodyshots ?? 0; leg += x.legshots ?? 0;
    }
    const first = (r.playerStats ?? []).flatMap((ps) => ps.kills ?? []).sort((a, b) => (a.roundTime ?? 0) - (b.roundTime ?? 0))[0];
    if (first?.killer === puuid) firstKills++;
  }
  return {
    matchId: d.matchInfo.matchId,
    mapId: d.matchInfo.mapId,
    queue: d.matchInfo.queueID,
    shots: { head, body, leg }, firstKills,
    startedAt: d.matchInfo.gameStartMillis,
    lengthMs: d.matchInfo.gameLengthMillis,
    won: mine ? !!mine.won : null,
    score: { own: mine?.roundsWon ?? 0, enemy: other?.roundsWon ?? 0 },
    agentId: me.characterId,
    kills: me.stats?.kills ?? 0, deaths: me.stats?.deaths ?? 0, assists: me.stats?.assists ?? 0,
    points: me.stats?.score ?? 0,
    rounds,
  };
}

// Averages over a list of normalized matches (null when empty).
export function computeStats(matches) {
  if (!matches.length) return null;
  const sum = (f) => matches.reduce((a, m) => a + f(m), 0);
  const rounds = sum((m) => m.rounds.length) || 1;
  const k = sum((m) => m.kills), d = sum((m) => m.deaths), a = sum((m) => m.assists);
  const shots = sum((m) => m.shots.head + m.shots.body + m.shots.leg);
  const wins = matches.filter((m) => m.won === true).length;
  const r1 = (x) => Math.round(x * 10) / 10;
  return {
    games: matches.length, wins, winRate: Math.round((wins / matches.length) * 100),
    kd: r1(k / Math.max(d, 1)), kda: r1((k + a) / Math.max(d, 1)),
    killsPerGame: r1(k / matches.length), deathsPerGame: r1(d / matches.length), assistsPerGame: r1(a / matches.length),
    hs: shots ? Math.round((sum((m) => m.shots.head) / shots) * 100) : 0,
    acs: Math.round(sum((m) => m.points) / rounds),
    adr: Math.round(sum((m) => m.rounds.reduce((x, r) => x + r.damage, 0)) / rounds),
    firstKillsPerGame: r1(sum((m) => m.firstKills) / matches.length),
  };
}

export async function getMatches(env, accountId, n = 10) {
  const count = Math.min(Math.max(Number(n) || 10, 1), 20);
  const { puuid } = await getTokens(env, accountId);
  const hist = await pd(env, accountId, `/match-history/v1/history/{puuid}?startIndex=0&endIndex=${count}&queue=competitive`);
  const settled = await Promise.allSettled(
    (hist.History ?? []).map((h) => pd(env, accountId, `/match-details/v1/matches/${h.MatchID}`)));
  const matches = settled
    .filter((s) => s.status === "fulfilled")
    .map((s) => normalizeMatch(s.value, puuid))
    .filter(Boolean);
  return { matches };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Full scoreboard + round-by-round summary of one match, from `me`'s point of view.
export function normalizeMatchDetail(d, puuid) {
  const players = d.players ?? [];
  const me = players.find((p) => p.subject === puuid);
  const rounds = d.roundResults ?? [];
  const acc = new Map(players.map((p) => [p.subject, { damage: 0, head: 0, body: 0, leg: 0, firstKills: 0, firstDeaths: 0 }]));
  for (const r of rounds) {
    for (const ps of r.playerStats ?? []) {
      const a = acc.get(ps.subject);
      if (!a) continue;
      for (const x of ps.damage ?? []) {
        a.damage += x.damage ?? 0; a.head += x.headshots ?? 0; a.body += x.bodyshots ?? 0; a.leg += x.legshots ?? 0;
      }
    }
    const kills = (r.playerStats ?? []).flatMap((ps) => ps.kills ?? [])
      .sort((x, y) => (x.roundTime ?? 0) - (y.roundTime ?? 0));
    if (kills[0]) {
      const k = acc.get(kills[0].killer), v = acc.get(kills[0].victim);
      if (k) k.firstKills++;
      if (v) v.firstDeaths++;
    }
  }
  const out = players.map((p) => {
    const a = acc.get(p.subject);
    const played = p.stats?.roundsPlayed || rounds.length || 1;
    const shots = a.head + a.body + a.leg;
    return {
      puuid: p.subject, name: p.gameName ?? null, tag: p.tagLine ?? null,
      teamId: p.teamId, agentId: p.characterId, tier: p.competitiveTier ?? 0,
      kills: p.stats?.kills ?? 0, deaths: p.stats?.deaths ?? 0, assists: p.stats?.assists ?? 0,
      acs: Math.round((p.stats?.score ?? 0) / played),
      adr: Math.round(a.damage / played),
      hs: shots ? Math.round((a.head / shots) * 100) : 0,
      firstKills: a.firstKills, firstDeaths: a.firstDeaths,
      isMe: p.subject === puuid,
    };
  }).sort((x, y) => x.teamId.localeCompare(y.teamId) || y.acs - x.acs);
  const teams = (d.teams ?? []).map((t) => ({ teamId: t.teamId, won: !!t.won, roundsWon: t.roundsWon ?? 0 }));
  return {
    matchId: d.matchInfo.matchId, mapId: d.matchInfo.mapId, queue: d.matchInfo.queueID,
    startedAt: d.matchInfo.gameStartMillis, lengthMs: d.matchInfo.gameLengthMillis,
    myTeamId: me?.teamId ?? null, teams, players: out,
    rounds: rounds.map((r) => ({
      n: r.roundNum + 1, winningTeam: r.winningTeam, result: r.roundResult ?? "", ceremony: r.roundCeremony ?? "",
      planted: !!r.bombPlanter, defused: !!r.bombDefuser,
    })),
  };
}

export async function getMatchDetail(env, accountId, matchId) {
  if (!UUID.test(String(matchId))) throw Object.assign(new Error("bad_request"), { status: 400 });
  const { puuid } = await getTokens(env, accountId);
  const detail = normalizeMatchDetail(await pd(env, accountId, `/match-details/v1/matches/${matchId}`), puuid);
  await fillNames(env, accountId, detail.players);
  return detail;
}

// Match details often omit names: look them up by puuid. Best effort, never fails the match.
export async function fillNames(env, accountId, players) {
  const missing = players.filter((p) => !p.name).map((p) => p.puuid);
  if (!missing.length) return;
  try {
    const list = await pdSend(env, accountId, "PUT", "/name-service/v2/players", missing);
    const by = new Map((Array.isArray(list) ? list : []).map((n) => [n.Subject, n]));
    for (const p of players) {
      const n = by.get(p.puuid);
      if (n?.GameName) { p.name = n.GameName; p.tag = n.TagLine ?? null; }
    }
  } catch { /* names stay hidden */ }
}

// Recent competitive form of any player (K/D, KDA, HS%...), from their last few games.
export async function getPlayerStats(env, accountId, puuid) {
  if (!UUID.test(String(puuid))) throw Object.assign(new Error("bad_request"), { status: 400 });
  const hist = await pd(env, accountId, `/match-history/v1/history/${puuid}?startIndex=0&endIndex=5&queue=competitive`);
  const settled = await Promise.allSettled((hist.History ?? []).map((h) => pd(env, accountId, `/match-details/v1/matches/${h.MatchID}`)));
  const matches = settled.filter((x) => x.status === "fulfilled").map((x) => normalizeMatch(x.value, puuid)).filter(Boolean);
  return { stats: computeStats(matches) };
}
