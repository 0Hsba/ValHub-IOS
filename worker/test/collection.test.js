import { describe, it, expect, beforeEach, vi } from "vitest";
import { applyEdit, normalizeOwned } from "../src/collection.js";
import worker from "../src/index.js";
import { _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env, riotMock } from "./helpers.js";

const loadout = () => ({
  Subject: "PUUID", Version: 7,
  Guns: [{ ID: "vandal", SkinID: "s0", SkinLevelID: "l0", ChromaID: "c0", CharmInstanceID: "i0", CharmID: "b0", CharmLevelID: "bl0" }, { ID: "phantom", SkinID: "p0", SkinLevelID: "pl0", ChromaID: "pc0" }],
  Sprays: [], Identity: { PlayerCardID: "card" }, Incognito: false,
});

describe("collection", () => {
  beforeEach(() => _resetCaches());
  it("applyEdit changes only the targeted weapon's skin", () => {
    const n = applyEdit(loadout(), { kind: "skin", weaponId: "vandal", skinId: "s1", skinLevelId: "l1", chromaId: "c1" });
    expect(n.Guns[0]).toMatchObject({ SkinID: "s1", SkinLevelID: "l1", ChromaID: "c1", CharmID: "b0" });
    expect(n.Guns[1].SkinID).toBe("p0");
  });
  it("applyEdit sets and removes a buddy", () => {
    const a = applyEdit(loadout(), { kind: "charm", weaponId: "phantom", charmId: "b9", charmLevelId: "bl9", charmInstanceId: "i9" });
    expect(a.Guns[1]).toMatchObject({ CharmID: "b9", CharmInstanceID: "i9" });
    const r = applyEdit(loadout(), { kind: "charmRemove", weaponId: "vandal" });
    expect(r.Guns[0].CharmID).toBeUndefined();
  });
  it("applyEdit rejects an unknown weapon and does not mutate its input", () => {
    const l = loadout();
    expect(() => applyEdit(l, { kind: "skin", weaponId: "nope" })).toThrow("unknown_weapon");
    applyEdit(l, { kind: "skin", weaponId: "vandal", skinId: "x", skinLevelId: "x", chromaId: "x" });
    expect(l.Guns[0].SkinID).toBe("s0");
  });
  it("normalizeOwned keeps charm instance ids", () => {
    expect(normalizeOwned({ Entitlements: [{ ItemID: "l1" }] }, {}, { Entitlements: [{ ItemID: "bl1", InstanceID: "inst" }] }))
      .toEqual({ levels: ["l1"], chromas: [], charms: [{ itemId: "bl1", instanceId: "inst" }] });
  });
  it("POST /loadout/equip PUTs the full edited loadout without Subject/Version", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    const f = riotMock((u, j) => (u.includes("playerloadout") ? j(loadout()) : new Response("", { status: 500 })));
    vi.stubGlobal("fetch", f);
    const r = await worker.fetch(new Request("https://w.test/loadout/equip", {
      method: "POST", headers: { "X-Access-Code": "secret" },
      body: JSON.stringify({ kind: "skin", weaponId: "vandal", skinId: "s1", skinLevelId: "l1", chromaId: "c1" }),
    }), e);
    expect(r.status).toBe(200);
    const put = f.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(String(put[0])).toContain("/personalization/v2/players/PUUID/playerloadout");
    const sent = JSON.parse(put[1].body);
    expect(sent.Guns[0].SkinID).toBe("s1");
    expect(sent.Subject).toBeUndefined(); expect(sent.Version).toBeUndefined();
  });
  it("POST /loadout/equip rejects a malformed edit with 400", async () => {
    const r = await worker.fetch(new Request("https://w.test/loadout/equip", { method: "POST", headers: { "X-Access-Code": "secret" }, body: JSON.stringify({ kind: "explode" }) }), env());
    expect(r.status).toBe(400);
  });
  it("GET /collection returns owned items and a trimmed loadout", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", riotMock((u, j) => {
      if (u.includes("playerloadout")) return j(loadout());
      if (u.includes("/store/v1/entitlements/PUUID/")) return j({ Entitlements: [{ ItemID: "x", InstanceID: "i" }] });
      return new Response("", { status: 500 });
    }));
    const r = await worker.fetch(new Request("https://w.test/collection", { headers: { "X-Access-Code": "secret" } }), e);
    const b = await r.json();
    expect(b.owned.levels).toEqual(["x"]);
    expect(b.loadout.Subject).toBeUndefined();
    expect(b.loadout.Guns).toHaveLength(2);
  });
  it("GET /collection falls back to the v3 loadout when v2 is gone, and reports the failing endpoint otherwise", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", riotMock((u, j) => {
      if (u.includes("playerloadout")) return u.includes("/v3/") ? j(loadout()) : new Response("", { status: 404 });
      return j({ Entitlements: [] });
    }));
    const ok = await worker.fetch(new Request("https://w.test/collection", { headers: { "X-Access-Code": "secret" } }), e);
    expect((await ok.json()).loadout.Guns).toHaveLength(2);
    _resetCaches();
    vi.stubGlobal("fetch", riotMock((u, j) => (u.includes("playerloadout") ? new Response("", { status: 500 }) : j({ Entitlements: [] }))));
    const bad = await worker.fetch(new Request("https://w.test/collection", { headers: { "X-Access-Code": "secret" } }), e);
    expect(bad.status).toBe(502);
    expect(await bad.json()).toMatchObject({ error: "upstream", status: 500, where: "/personalization/v2/players/{puuid}/playerloadout" });
  });
});

describe("presets", () => {
  it("applies a saved set to existing weapons only and keeps everything else", () => {
    const n = applyEdit(loadout(), { kind: "preset", guns: [
      { ID: "vandal", SkinID: "s9", SkinLevelID: "l9", ChromaID: "c9" },
      { ID: "ghost", SkinID: "g", SkinLevelID: "g", ChromaID: "g" },
      { ID: "phantom", SkinID: 5, SkinLevelID: "x", ChromaID: "x" },
    ] });
    expect(n.Guns[0]).toEqual({ ID: "vandal", SkinID: "s9", SkinLevelID: "l9", ChromaID: "c9" }); // charm removed: preset had none
    expect(n.Guns[1].SkinID).toBe("p0"); // invalid entry ignored
    expect(n.Guns).toHaveLength(2);
    expect(n.Identity).toEqual({ PlayerCardID: "card" });
  });
});
