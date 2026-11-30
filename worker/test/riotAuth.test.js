import { describe, it, expect, vi, beforeEach } from "vitest";
import { getTokens, parseTokenFromRedirect, SessionExpired, _resetCaches } from "../src/riotAuth.js";
import { saveAccount } from "../src/accounts.js";
import { env, riotMock } from "./helpers.js";

const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
function mockFetch(location) {
  return vi.fn(async (url) => {
    if (String(url).startsWith("https://auth.riotgames.com/authorize"))
      return new Response(null, { status: 303, headers: { location } });
    if (String(url).includes("entitlements")) return ok({ entitlements_token: "ENT" });
    if (String(url).includes("userinfo")) return ok({ sub: "PUUID" });
    if (String(url).includes("valorant-api.com/v1/version")) return ok({ data: { riotClientVersion: "release-1.0-shipping-1-1" } });
    throw new Error("unexpected " + url);
  });
}
const good = "https://playvalorant.com/opt_in#access_token=AT&id_token=x&expires_in=3600";

describe("riotAuth", () => {
  beforeEach(() => _resetCaches());

  it("parseTokenFromRedirect extracts access_token and expires_in", () => {
    expect(parseTokenFromRedirect(good)).toEqual({ accessToken: "AT", expiresIn: 3600 });
  });
  it("getTokens throws SessionExpired when redirect goes to login page", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    vi.stubGlobal("fetch", mockFetch("https://authenticate.riotgames.com/?login"));
    await expect(getTokens(e, "main")).rejects.toBeInstanceOf(SessionExpired);
  });
  it("getTokens throws SessionExpired for unknown account", async () => {
    await expect(getTokens(env(), "ghost")).rejects.toBeInstanceOf(SessionExpired);
  });
  it("getTokens reuses cached token (one authorize call for two getTokens)", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    const f = mockFetch(good); vi.stubGlobal("fetch", f);
    const t = await getTokens(e, "main"); await getTokens(e, "main");
    expect(t).toMatchObject({ accessToken: "AT", entitlement: "ENT", puuid: "PUUID", shard: "eu" });
    expect(f.mock.calls.filter(([u]) => String(u).includes("/authorize")).length).toBe(1);
  });
  it("shares one refresh between parallel getTokens calls", async () => {
    const e = env(); await saveAccount(e, "main", { cookies: { ssid: "s" }, region: "eu", shard: "eu" });
    const f = riotMock((u, j) => j({}));
    vi.stubGlobal("fetch", f);
    const { getTokens } = await import("../src/riotAuth.js");
    await Promise.all([getTokens(e, "main"), getTokens(e, "main"), getTokens(e, "main"), getTokens(e, "main")]);
    expect(f.mock.calls.filter(([u]) => String(u).includes("/authorize"))).toHaveLength(1);
  });
});
