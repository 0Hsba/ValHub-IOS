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
  const team = (d.players ?? []).filter((p) => p.teamId === me.teamId).sort((a, b) => (b.stats?.score ?? 0) - (a.stats?.score ?? 0));
  return {
    matchId: d.matchInfo.matchId,
    mapId: d.matchInfo.mapId,
    queue: d.matchInfo.queueID,
    place: team.findIndex((p) => p.subject === puuid) + 1,
    mates: team.filter((p) => p.subject !== puuid).map((p) => p.subject),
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

// Compact record of one match, small enough to keep ~100 of them in KV.
export function slimMatch(m) {
  return {
    id: m.matchId, at: m.startedAt, map: m.mapId, agent: m.agentId, won: m.won,
    k: m.kills, d: m.deaths, a: m.assists, pts: m.points,
    r: m.rounds.length, dmg: m.rounds.reduce((x, r) => x + r.damage, 0),
    hd: m.shots.head, bd: m.shots.body, lg: m.shots.leg, fk: m.firstKills,
    pl: m.place ?? 0, tm: m.mates ?? [],
  };
}

const r1 = (x) => Math.round(x * 10) / 10;
// Averages over slim matches (null when empty).
export function computeStats(list) {
  if (!list.length) return null;
  const sum = (f) => list.reduce((acc, m) => acc + f(m), 0);
  const rounds = sum((m) => m.r) || 1;
  const k = sum((m) => m.k), d = sum((m) => m.d), a = sum((m) => m.a);
  const shots = sum((m) => m.hd + m.bd + m.lg);
  const wins = list.filter((m) => m.won === true).length;
  return {
    games: list.length, wins, winRate: Math.round((wins / list.length) * 100),
    kd: r1(k / Math.max(d, 1)), kda: r1((k + a) / Math.max(d, 1)),
    killsPerGame: r1(k / list.length), deathsPerGame: r1(d / list.length), assistsPerGame: r1(a / list.length),
    hs: shots ? Math.round((sum((m) => m.hd) / shots) * 100) : 0,
    acs: Math.round(sum((m) => m.pts) / rounds),
    adr: Math.round(sum((m) => m.dmg) / rounds),
    firstKillsPerGame: r1(sum((m) => m.fk) / list.length),
    mvps: list.filter((m) => m.pl === 1).length,
  };
}

// Players you queue with most (at least `min` games together) and your win rate with them.
export function frequentMates(list, min = 3, max = 5) {
  const by = new Map();
  for (const m of list) for (const id of m.tm ?? []) { const x = by.get(id) ?? { puuid: id, games: 0, wins: 0 }; x.games++; if (m.won === true) x.wins++; by.set(id, x); }
  return [...by.values()].filter((x) => x.games >= min).sort((a, b) => b.games - a.games).slice(0, max)
    .map((x) => ({ puuid: x.puuid, games: x.games, winRate: Math.round((x.wins / x.games) * 100) }));
}

// Stats grouped by agent or map, most played first.
export function groupStats(list, key, max = 8) {
  const groups = new Map();
  for (const m of list) { if (m[key]) groups.set(m[key], [...(groups.get(m[key]) ?? []), m]); }
  return [...groups].map(([id, g]) => {
    const s = computeStats(g);
    return { id, games: s.games, winRate: s.winRate, kd: s.kd, hs: s.hs, acs: s.acs };
  }).sort((x, y) => y.games - x.games).slice(0, max);
}

// For each map, the agent you do best with (at least 2 games), best win rate first.
export function bestAgentByMap(list, max = 6) {
  const combos = new Map();
  for (const m of list) if (m.map && m.agent) { const k = `${m.map}|${m.agent}`; combos.set(k, [...(combos.get(k) ?? []), m]); }
  const best = new Map();
  for (const [k, g] of combos) {
    if (g.length < 2) continue;
    const [map, agent] = k.split("|");
    const s = computeStats(g);
    const cur = best.get(map);
    if (!cur || s.winRate > cur.winRate || (s.winRate === cur.winRate && s.games > cur.games)) best.set(map, { map, agent, games: s.games, winRate: s.winRate, kd: s.kd });
  }
  return [...best.values()].sort((a, b) => b.games - a.games).slice(0, max);
}

export const QUEUES = ["competitive", "unrated", "swiftplay", "spikerush", "deathmatch", "premier"];

export async function getMatches(env, accountId, n = 10, queue = "competitive") {
  if (!QUEUES.includes(queue)) throw Object.assign(new Error("bad_request"), { status: 400 });
  const count = Math.min(Math.max(Number(n) || 10, 1), 20);
  const { puuid } = await getTokens(env, accountId);
  const hist = await pd(env, accountId, `/match-history/v1/history/{puuid}?startIndex=0&endIndex=${count}&queue=${queue}`);
  const settled = await Promise.allSettled(
    (hist.History ?? []).map((h) => pd(env, accountId, `/match-details/v1/matches/${h.MatchID}`)));
  const matches = settled
    .filter((s) => s.status === "fulfilled")
    .map((s) => normalizeMatch(s.value, puuid))
    .filter(Boolean);
  return { matches };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Your kills per weapon (damageItem is a weapon id for guns, a label like "Ultimate" or "Melee" otherwise).
export function weaponKills(rounds, puuid) {
  const c = new Map();
  for (const r of rounds) for (const ps of r.playerStats ?? []) for (const k of ps.kills ?? []) {
    if (k.killer !== puuid) continue;
    const w = k.finishingDamage?.damageItem || "Other";
    c.set(w, (c.get(w) ?? 0) + 1);
  }
  return [...c].map(([weapon, count]) => ({ weapon, count })).sort((a, b) => b.count - a.count);
}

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
  // Head-to-head with `me`: how often I killed each player and how often they killed me.
  const duel = new Map();
  const bump = (id, f) => { const x = duel.get(id) ?? { puuid: id, kills: 0, deaths: 0 }; x[f]++; duel.set(id, x); };
  for (const r of rounds) for (const ps of r.playerStats ?? []) for (const k of ps.kills ?? []) {
    if (k.killer === puuid && k.victim !== puuid) bump(k.victim, "kills");
    else if (k.victim === puuid && k.killer !== puuid) bump(k.killer, "deaths");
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
    myTeamId: me?.teamId ?? null, teams, players: out, duels: [...duel.values()], weaponKills: weaponKills(rounds, puuid),
    rounds: rounds.map((r) => ({
      n: r.roundNum + 1, winningTeam: r.winningTeam, result: r.roundResult ?? "", ceremony: r.roundCeremony ?? "",
      planted: !!r.bombPlanter, defused: !!r.bombDefuser,
      kills: (r.playerStats ?? []).flatMap((ps) => ps.kills ?? []).sort((a, b) => (a.roundTime ?? 0) - (b.roundTime ?? 0))
        .map((k) => ({ killer: k.killer, victim: k.victim, t: Math.round((k.roundTime ?? 0) / 1000), weapon: k.finishingDamage?.damageItem ?? "" })),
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
  return { stats: computeStats(matches.map(slimMatch)) };
}
