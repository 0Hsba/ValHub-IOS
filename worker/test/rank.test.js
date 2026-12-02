import { describe, it, expect, beforeEach, vi } from "vitest";
import { normalizeRank } from "../src/rank.js";
import worker from "../src/index.js";
import { _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env, riotMock } from "./helpers.js";

const mmr = { LatestCompetitiveUpdate: { TierAfterUpdate: 14, RankedRatingAfterUpdate: 47, RankedRatingEarned: -18 } };
const upd = { Matches: [{ MatchID: "m1", MapID: "/Game/Maps/Ascent", MatchStartTime: 1, TierBeforeUpdate: 14, TierAfterUpdate: 14, RankedRatingAfterUpdate: 47, RankedRatingEarned: -18 }] };

describe("rank", () => {
  beforeEach(() => _resetCaches());
  it("normalizes tier, rr and last change", () => {
    const r = normalizeRank(mmr, upd);
    expect(r).toMatchObject({ tier: 14, rr: 47, lastChange: -18 });
    expect(r.updates[0]).toMatchObject({ matchId: "m1", rrEarned: -18 });
  });
  it("unrated player gives tier 0 and no updates", () => {
    expect(normalizeRank({}, {})).toEqual({ tier: 0, rr: 0, lastChange: 0, seasons: [], updates: [] });
  });
  it("GET /rank returns normalized rank", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", riotMock((u, j) => (u.includes("competitiveupdates") ? j(upd) : u.includes("/mmr/v1/players/PUUID") ? j(mmr) : new Response("", { status: 500 }))));
    const r = await worker.fetch(new Request("https://w.test/rank", { headers: { "X-Access-Code": "secret" } }), e);
    expect(r.status).toBe(200);
    expect((await r.json()).tier).toBe(14);
  });
});
