import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { normalizeStorefront } from "../src/shop.js";
import worker from "../src/index.js";
import { _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env } from "./helpers.js";

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));

describe("normalizeStorefront", () => {
  it("normalizes the accessory store with Kingdom Credits prices", () => {
    const KC = "85ca954a-41f2-ce94-9b45-8ca3dd39a00d";
    const raw = { ...fx("storefront.json"), AccessoryStore: {
      AccessoryStoreRemainingDurationInSeconds: 99,
      AccessoryStoreOffers: [{ Offer: { OfferID: "o1", Cost: { [KC]: 4000 }, Rewards: [{ ItemTypeID: "dd3bf334-87f3-40bd-b043-682a57a8dc3a", ItemID: "buddy-lvl", Quantity: 1 }] } }, { Offer: { OfferID: "o2", Rewards: [] } }],
    } };
    const s = normalizeStorefront(raw);
    expect(s.accessories).toEqual([{ offerId: "o1", itemTypeId: "dd3bf334-87f3-40bd-b043-682a57a8dc3a", itemId: "buddy-lvl", quantity: 1, cost: 4000 }]);
    expect(s.accessoriesEndInSeconds).toBe(99);
  });
  it("accessories is empty when AccessoryStore is absent", () => {
    const s = normalizeStorefront(fx("storefront.json"));
    expect(s.accessories).toEqual([]);
    expect(s.accessoriesEndInSeconds).toBe(0);
  });
  it("normalizes 4 daily offers with cost in VP", () => {
    const s = normalizeStorefront(fx("storefront.json"));
    expect(s.daily).toHaveLength(4);
    expect(s.daily[0].cost).toBe(1775);
    expect(s.dailyEndsInSeconds).toBe(3600);
    expect(s.bundles[0]).toEqual({ id: "bundle-1", endsInSeconds: 500000 });
  });
  it("nightMarket is null when BonusStore absent", () => {
    const s = normalizeStorefront(fx("storefront.json"));
    expect(s.nightMarket).toBeNull();
    expect(s.nightMarketEndsInSeconds).toBeNull();
  });
  it("nightMarket lists 6 offers with discount percent", () => {
    const s = normalizeStorefront(fx("storefront-night.json"));
    expect(s.nightMarket).toHaveLength(6);
    expect(s.nightMarket[0]).toMatchObject({ cost: 2000, discountedCost: 1400, discountPercent: 30 });
  });
});

describe("GET /shop", () => {
  beforeEach(() => _resetCaches());
  const call = (e) => worker.fetch(new Request("https://w.test/shop?account=main", { headers: { "X-Access-Code": "secret" } }), e);

  it("returns 401 session_expired when auth fails", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", vi.fn(async (u) =>
      String(u).includes("valorant-api") ? new Response(JSON.stringify({ data: { riotClientVersion: "v" } }))
        : new Response(null, { status: 303, headers: { location: "https://authenticate.riotgames.com/" } })));
    const r = await call(e);
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "session_expired" });
  });
  it("returns the normalized shop when everything works", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", vi.fn(async (u) => {
      u = String(u);
      if (u.includes("valorant-api")) return new Response(JSON.stringify({ data: { riotClientVersion: "v" } }));
      if (u.includes("/authorize")) return new Response(null, { status: 303, headers: { location: "https://p.com/#access_token=AT&expires_in=3600" } });
      if (u.includes("entitlements")) return new Response(JSON.stringify({ entitlements_token: "E" }));
      if (u.includes("userinfo")) return new Response(JSON.stringify({ sub: "P" }));
      if (u.includes("pd.eu.a.pvp.net/store/v3")) return new Response(JSON.stringify(fx("storefront.json")));
      throw new Error("unexpected " + u);
    }));
    const r = await call(e);
    expect(r.status).toBe(200);
    expect((await r.json()).daily).toHaveLength(4);
  });
});

import { normalizeOffers } from "../src/prices.js";
describe("prices", () => {
  it("keeps only VP offers, keyed by the reward item id (lowercase)", () => {
    const VPID = "85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741";
    expect(normalizeOffers({ Offers: [
      { OfferID: "O1", Cost: { [VPID]: 1775 }, Rewards: [{ ItemID: "ABC" }] },
      { OfferID: "O2", Cost: { other: 5 }, Rewards: [{ ItemID: "X" }] },
      { OfferID: "O3", Cost: { [VPID]: 875 } } ] })).toEqual({ abc: 1775, o3: 875 });
  });
});

import { mergeShopDay } from "../src/history.js";
describe("shop history", () => {
  it("keeps one entry per day, newest first, and ignores empty shops", () => {
    let l = mergeShopDay([], "2026-12-01", ["a", "b"]);
    l = mergeShopDay(l, "2026-12-02", ["c"]);
    l = mergeShopDay(l, "2026-12-02", ["c", "d"]);
    expect(l).toEqual([{ day: "2026-12-02", offers: ["c", "d"] }, { day: "2026-12-01", offers: ["a", "b"] }]);
    expect(mergeShopDay(l, "2026-12-03", [])).toBe(l);
  });
});
