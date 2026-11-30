import { describe, it, expect, beforeEach, vi } from "vitest";
import { normalizePregame } from "../src/pregame.js";
import worker from "../src/index.js";
import { _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env, riotMock } from "./helpers.js";

const MATCH = "11111111-1111-1111-1111-111111111111";
const AGENT = "22222222-2222-2222-2222-222222222222";
const match = {
  ID: MATCH, MapID: "/Game/Maps/Ascent", PregameState: "character_select_active",
  AllyTeam: { Players: [
    { Subject: "PUUID", CharacterID: AGENT, CharacterSelectionState: "selected" },
    { Subject: "ALLY", CharacterID: "", CharacterSelectionState: "" },
    { Subject: "ALLY2", CharacterID: "a3", CharacterSelectionState: "locked" },
  ] },
};
const call = (e, path, init = {}) => worker.fetch(new Request("https://w.test" + path, { ...init, headers: { "X-Access-Code": "secret" } }), e);
const acct = async () => { const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" }); return e; };

describe("pregame", () => {
  beforeEach(() => _resetCaches());
  it("normalizePregame finds my pick, lock state and allies", () => {
    const n = normalizePregame(match, "PUUID", [AGENT]);
    expect(n).toMatchObject({ matchId: MATCH, myAgent: AGENT, locked: false, owned: [AGENT] });
    expect(n.allies).toEqual([{ agentId: null, locked: false }, { agentId: "a3", locked: true }]);
  });
  it("GET /pregame is idle when Riot answers 404 (not in agent select)", async () => {
    const e = await acct();
    vi.stubGlobal("fetch", riotMock((u) => (u.includes("glz-eu-1.eu.a.pvp.net/pregame/v1/players/PUUID") ? new Response("{}", { status: 404 }) : new Response("", { status: 500 }))));
    expect(await (await call(e, "/pregame")).json()).toEqual({ state: "idle" });
  });
  it("GET /pregame returns the select state with owned agents", async () => {
    const e = await acct();
    vi.stubGlobal("fetch", riotMock((u, j) => {
      if (u.includes("/pregame/v1/players/PUUID")) return j({ MatchID: MATCH });
      if (u.includes(`/pregame/v1/matches/${MATCH}`)) return j(match);
      if (u.includes("/store/v1/entitlements/PUUID/")) return j({ Entitlements: [{ ItemID: AGENT }] });
      return new Response("", { status: 500 });
    }));
    const b = await (await call(e, "/pregame")).json();
    expect(b).toMatchObject({ state: "select", myAgent: AGENT, });
    expect(b.owned).toContain(AGENT);
    expect(b.owned).toContain("eb93336a-449b-9c1b-0a54-a891f7921d69");
  });
  it("POST /pregame/lock calls the lock endpoint for the given match and agent", async () => {
    const e = await acct();
    const f = riotMock((u, j) => j({}));
    vi.stubGlobal("fetch", f);
    const r = await call(e, "/pregame/lock", { method: "POST", body: JSON.stringify({ matchId: MATCH, agentId: AGENT }) });
    expect(r.status).toBe(200);
    const hit = f.mock.calls.find(([u, i]) => i?.method === "POST" && String(u).includes("/lock/"));
    expect(String(hit[0])).toBe(`https://glz-eu-1.eu.a.pvp.net/pregame/v1/matches/${MATCH}/lock/${AGENT}`);
  });
  it("POST /pregame/select rejects non-UUID ids (no path injection) with 400", async () => {
    const e = await acct();
    const r = await call(e, "/pregame/select", { method: "POST", body: JSON.stringify({ matchId: "../x", agentId: AGENT }) });
    expect(r.status).toBe(400);
  });
  it("lock refused by Riot gives 502 upstream", async () => {
    const e = await acct();
    vi.stubGlobal("fetch", riotMock(() => new Response("{}", { status: 409 })));
    const r = await call(e, "/pregame/lock", { method: "POST", body: JSON.stringify({ matchId: MATCH, agentId: AGENT }) });
    expect(r.status).toBe(502);
  });
});
