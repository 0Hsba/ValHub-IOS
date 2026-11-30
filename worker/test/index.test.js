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
