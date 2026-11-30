import { describe, it, expect, beforeEach, vi } from "vitest";
import { normalizeContracts } from "../src/contracts.js";
import worker from "../src/index.js";
import { _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env, riotMock } from "./helpers.js";

const raw = {
  Contracts: [{ ContractDefinitionID: "pass-1", ProgressionLevelReached: 12, ProgressionTowardsNextLevel: 3500, ContractProgression: { TotalProgressionEarned: 60000 } }],
  Missions: [
    { ID: "m-daily", Complete: false, ExpirationTime: "2026-12-01T05:00:00Z", Objectives: { o1: 1 } },
    { ID: "m-weekly", Complete: true, ExpirationTime: "2026-12-07T05:00:00Z", Objectives: { o2: 5, o3: 2 } },
  ],
  MissionMetadata: { WeeklyRefillTime: "2026-12-07T05:00:00Z" },
};

describe("contracts", () => {
  beforeEach(() => _resetCaches());
  it("normalizes passes, missions and weekly refill", () => {
    const c = normalizeContracts(raw);
    expect(c.contracts[0]).toEqual({ id: "pass-1", levelReached: 12, progressToNext: 3500, totalXp: 60000 });
    expect(c.missions[1]).toMatchObject({ id: "m-weekly", complete: true, objectives: [{ id: "o2", progress: 5 }, { id: "o3", progress: 2 }] });
    expect(c.weeklyRefillTime).toBe("2026-12-07T05:00:00Z");
  });
  it("empty response gives empty lists, not a crash", () => {
    expect(normalizeContracts({})).toEqual({ contracts: [], missions: [], weeklyRefillTime: null });
  });
  it("GET /contracts works end to end", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", riotMock((u, j) => (u.includes("/contracts/v1/contracts/PUUID") ? j(raw) : new Response("", { status: 500 }))));
    const r = await worker.fetch(new Request("https://w.test/contracts", { headers: { "X-Access-Code": "secret" } }), e);
    expect((await r.json()).missions).toHaveLength(2);
  });
});
