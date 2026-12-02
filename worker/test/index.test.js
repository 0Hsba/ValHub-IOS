import { describe, it, expect } from "vitest";
import worker from "../src/index.js";
import { env } from "./helpers.js";

const req = (path, init = {}, code = "secret") =>
  new Request("https://w.test" + path, { ...init, headers: { ...(code ? { "X-Access-Code": code } : {}), "Content-Type": "application/json" } });

describe("worker access", () => {
  it("401 without X-Access-Code", async () => {
    const r = await worker.fetch(req("/accounts", {}, null), env());
    expect(r.status).toBe(401);
  });
  it("401 with wrong code and no account info", async () => {
    const e = env();
    await worker.fetch(req("/session/main", { method: "PUT", body: JSON.stringify({ cookies: { ssid: "x" }, region: "eu", shard: "eu" }) }), e);
    const r = await worker.fetch(req("/accounts", {}, "nope"), e);
    expect(r.status).toBe(401);
    expect(await r.text()).toBe('{"error":"unauthorized"}');
  });
  it("PUT /session/main stores account then GET /accounts lists it", async () => {
    const e = env();
    const put = await worker.fetch(req("/session/main", { method: "PUT", body: JSON.stringify({ cookies: { ssid: "x" }, region: "eu", shard: "eu" }) }), e);
    expect(put.status).toBe(204);
    const r = await worker.fetch(req("/accounts"), e);
    expect((await r.json()).accounts).toEqual([{ id: "main", label: "main" }]);
  });
  it("PUT without ssid is rejected", async () => {
    const r = await worker.fetch(req("/session/main", { method: "PUT", body: JSON.stringify({ cookies: {} }) }), env());
    expect(r.status).toBe(400);
  });

  const put = (e, id, extra = {}) => worker.fetch(req(`/session/${id}`, { method: "PUT", body: JSON.stringify({ cookies: { ssid: "x" }, region: "eu", shard: "eu", ...extra }) }), e);

  it("stores a label and lists it", async () => {
    const e = env();
    await put(e, "alt", { label: "Smurf" });
    expect((await (await worker.fetch(req("/accounts"), e)).json()).accounts).toEqual([{ id: "alt", label: "Smurf" }]);
  });
  it("accepts 5 accounts, refuses the 6th with 409, but still updates an existing one", async () => {
    const e = env();
    for (const id of ["a", "b", "c", "d", "e"]) expect((await put(e, id)).status).toBe(204);
    expect((await put(e, "f")).status).toBe(409);
    expect((await put(e, "a")).status).toBe(204);
  });
  it("DELETE /session/:id removes the account, frees a slot, and needs the access code", async () => {
    const e = env();
    for (const id of ["a", "b", "c", "d", "e"]) await put(e, id);
    expect((await worker.fetch(req("/session/a", { method: "DELETE" }, null), e)).status).toBe(401);
    expect((await worker.fetch(req("/session/a", { method: "DELETE" }), e)).status).toBe(204);
    expect((await put(e, "f")).status).toBe(204);
  });
});

import { it as it2, expect as expect2 } from "vitest";
it2("GET /history returns the stored history (empty by default)", async () => {
  const e = env();
  const r = await worker.fetch(new Request("https://w.test/history", { headers: { "X-Access-Code": "secret" } }), e);
  expect2(r.status).toBe(200);
  expect2(await r.json()).toEqual({ history: [] });
});

import { safeEqual, _resetFails } from "../src/index.js";

describe("worker hardening", () => {
  const put = (body, path = "/session/main") => worker.fetch(req(path, { method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body) }), env());
  it("rejects a region or shard that could redirect Riot tokens to another host", async () => {
    expect((await put({ cookies: { ssid: "x" }, region: "eu", shard: "evil.com/#" })).status).toBe(400);
    expect((await put({ cookies: { ssid: "x" }, region: "x", shard: "eu" })).status).toBe(400);
    expect((await put({ cookies: { ssid: "x" } })).status).toBe(400);
  });
  it("rejects cookies with header-injection characters or wrong types", async () => {
    expect((await put({ cookies: { ssid: "a\r\nX: y" }, region: "eu", shard: "eu" })).status).toBe(400);
    expect((await put({ cookies: { ssid: "a; b=c" }, region: "eu", shard: "eu" })).status).toBe(400);
    expect((await put({ cookies: { ssid: 5 }, region: "eu", shard: "eu" })).status).toBe(400);
    expect((await put({ cookies: ["ssid"], region: "eu", shard: "eu" })).status).toBe(400);
  });
  it("malformed JSON gives 400, not 502", async () => {
    expect((await put("{nope")).status).toBe(400);
    expect((await put("null")).status).toBe(400);
  });
  it("rejects a weird account id in the path or query", async () => {
    expect((await worker.fetch(req("/rank?account=../../x"), env())).status).toBe(400);
    expect((await put({ cookies: { ssid: "x" }, region: "eu", shard: "eu" }, "/session/a%2Fb")).status).toBe(404);
  });
  it("CORS only for the app origin", async () => {
    const ok = await worker.fetch(new Request("https://w.test/accounts", { headers: { "X-Access-Code": "secret", Origin: "https://0hsba.github.io" } }), env());
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("https://0hsba.github.io");
    const bad = await worker.fetch(new Request("https://w.test/accounts", { headers: { "X-Access-Code": "secret", Origin: "https://evil.example" } }), env());
    expect(bad.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
  });
  it("safeEqual compares exactly", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual(null, "abc")).toBe(false);
  });
  it("blocks an address after 10 wrong codes", async () => {
    _resetFails();
    const bad = () => worker.fetch(new Request("https://w.test/accounts", { headers: { "X-Access-Code": "no", "CF-Connecting-IP": "9.9.9.9" } }), env());
    for (let i = 0; i < 10; i++) expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(429);
    const good = await worker.fetch(new Request("https://w.test/accounts", { headers: { "X-Access-Code": "secret", "CF-Connecting-IP": "9.9.9.9" } }), env());
    expect(good.status).toBe(429);
    _resetFails();
  });
});
