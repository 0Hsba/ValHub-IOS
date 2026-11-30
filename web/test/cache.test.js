import { describe, it, expect } from "vitest";
import { withCache } from "../cache.js";

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
const apiErr = Object.assign(new Error("session_expired"), { status: 401 });

describe("withCache", () => {
  it("returns fresh data and stores it", async () => {
    const st = mem();
    const r = await withCache("k", async () => ({ a: 1 }), st);
    expect(r).toMatchObject({ data: { a: 1 }, offline: false });
    expect(JSON.parse(st.getItem("k")).data).toEqual({ a: 1 });
  });
  it("falls back to cache with offline=true when the network fails", async () => {
    const st = mem();
    await withCache("k", async () => ({ a: 1 }), st);
    const r = await withCache("k", async () => { throw new TypeError("Failed to fetch"); }, st);
    expect(r).toMatchObject({ data: { a: 1 }, offline: true });
    expect(typeof r.at).toBe("number");
  });
  it("never hides a server answer (401 etc.) behind the cache", async () => {
    const st = mem();
    await withCache("k", async () => ({ a: 1 }), st);
    await expect(withCache("k", async () => { throw apiErr; }, st)).rejects.toBe(apiErr);
  });
  it("rethrows the network error when there is no cache yet", async () => {
    await expect(withCache("k", async () => { throw new TypeError("x"); }, mem())).rejects.toBeInstanceOf(TypeError);
  });
  it("survives a corrupt cache entry", async () => {
    const st = mem(); st.setItem("k", "{pas du json");
    await expect(withCache("k", async () => { throw new TypeError("x"); }, st)).rejects.toBeInstanceOf(TypeError);
  });
});
