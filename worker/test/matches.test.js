import { describe, it, expect, beforeEach, vi } from "vitest";
import { normalizeMatch, normalizeMatchDetail } from "../src/matches.js";
import worker from "../src/index.js";
import { _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env, riotMock } from "./helpers.js";

const details = (id = "m1") => ({
  matchInfo: { matchId: id, mapId: "/Game/Maps/Ascent", queueID: "competitive", gameStartMillis: 1000, gameLengthMillis: 1800000 },
  players: [
    { subject: "PUUID", teamId: "Blue", characterId: "agent-1", stats: { kills: 20, deaths: 10, assists: 5, score: 5000 } },
    { subject: "OTHER", teamId: "Red", characterId: "agent-2", stats: { kills: 5, deaths: 20, assists: 1, score: 1000 } },
  ],
  teams: [{ teamId: "Blue", won: true, roundsWon: 13 }, { teamId: "Red", won: false, roundsWon: 9 }],
  roundResults: [
    { roundNum: 0, winningTeam: "Blue", playerStats: [{ subject: "PUUID", kills: [{}, {}], damage: [{ damage: 150 }, { damage: 60 }] }] },
    { roundNum: 1, winningTeam: "Red", playerStats: [{ subject: "PUUID", kills: [], damage: [] }] },
  ],
});

describe("matches", () => {
  beforeEach(() => _resetCaches());
  it("normalizeMatch computes KDA, score, win and per-round data", () => {
    const m = normalizeMatch(details(), "PUUID");
    expect(m).toMatchObject({ won: true, score: { own: 13, enemy: 9 }, kills: 20, deaths: 10, assists: 5, agentId: "agent-1" });
    expect(m.rounds).toEqual([{ n: 1, won: true, kills: 2, damage: 210 }, { n: 2, won: false, kills: 0, damage: 0 }]);
  });
  it("normalizeMatch returns null when the player is absent", () => {
    expect(normalizeMatch(details(), "NOBODY")).toBeNull();
  });
  it("GET /matches skips a match whose details fail", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", riotMock((u, j) => {
      if (u.includes("match-history")) return j({ History: [{ MatchID: "ok" }, { MatchID: "bad" }] });
      if (u.includes("match-details/v1/matches/ok")) return j(details("ok"));
      return new Response("", { status: 500 });
    }));
    const r = await worker.fetch(new Request("https://w.test/matches?n=5", { headers: { "X-Access-Code": "secret" } }), e);
    const body = await r.json();
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0].matchId).toBe("ok");
  });
  it("normalizeMatchDetail builds a sorted scoreboard with ACS, ADR, HS% and first bloods", () => {
    const d = details();
    d.players[0].gameName = "Rx"; d.players[0].tagLine = "EUW"; d.players[0].competitiveTier = 14;
    d.players[0].stats.roundsPlayed = 2;
    d.players[1].stats.roundsPlayed = 2;
    d.roundResults[0].roundResult = "Elimination";
    d.roundResults[0].playerStats = [
      { subject: "PUUID", kills: [{ killer: "PUUID", victim: "OTHER", roundTime: 5000 }], damage: [{ damage: 100, headshots: 1, bodyshots: 1, legshots: 0 }] },
      { subject: "OTHER", kills: [], damage: [{ damage: 40, headshots: 0, bodyshots: 2, legshots: 0 }] },
    ];
    const r = normalizeMatchDetail(d, "PUUID");
    expect(r.myTeamId).toBe("Blue");
    expect(r.players.map((p) => p.puuid)).toEqual(["PUUID", "OTHER"]); // Blue before Red
    expect(r.players[0]).toMatchObject({ name: "Rx", tag: "EUW", tier: 14, acs: 2500, adr: 50, hs: 50, firstKills: 1, isMe: true });
    expect(r.players[1]).toMatchObject({ firstDeaths: 1, hs: 0, isMe: false });
    expect(r.rounds[0]).toMatchObject({ n: 1, winningTeam: "Blue", result: "Elimination" });
    expect(r.teams).toEqual([{ teamId: "Blue", won: true, roundsWon: 13 }, { teamId: "Red", won: false, roundsWon: 9 }]);
  });
  it("GET /matches/:id returns the detail and rejects a malformed id", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", riotMock((u, j) => (u.includes("match-details") ? j(details("x")) : new Response("", { status: 500 }))));
    const id = "0f0f0f0f-0f0f-0f0f-0f0f-0f0f0f0f0f0f";
    const ok = await worker.fetch(new Request(`https://w.test/matches/${id}`, { headers: { "X-Access-Code": "secret" } }), e);
    expect((await ok.json()).players).toHaveLength(2);
    const bad = await worker.fetch(new Request("https://w.test/matches/not-an-id", { headers: { "X-Access-Code": "secret" } }), e);
    expect(bad.status).toBe(404);
  });
});

import { fillNames } from "../src/matches.js";
describe("fillNames", () => {
  it("leaves players untouched when the lookup fails", async () => {
    const players = [{ puuid: "a", name: null, tag: null }];
    await fillNames({}, "acc", players).catch(() => {});
    expect(players[0].name).toBeNull();
  });
});

import { computeStats } from "../src/matches.js";
describe("computeStats", () => {
  it("averages K/D, KDA, HS% and win rate", () => {
    const m = (won, k, d, a, head, body) => ({ won, kills: k, deaths: d, assists: a, points: 2000, firstKills: 1, shots: { head, body, leg: 0 }, rounds: [{ damage: 150 }, { damage: 50 }] });
    const s = computeStats([m(true, 20, 10, 5, 3, 7), m(false, 10, 10, 5, 1, 9)]);
    expect(s).toMatchObject({ games: 2, wins: 1, winRate: 50, kd: 1.5, kda: 2, hs: 20, acs: 1000, adr: 100 });
    expect(computeStats([])).toBeNull();
  });
});

import { getPlayerStats } from "../src/matches.js";
it("getPlayerStats rejects a malformed puuid", async () => {
  await expect(getPlayerStats({}, "a", "nope")).rejects.toMatchObject({ status: 400 });
});
