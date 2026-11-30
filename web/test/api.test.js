import { describe, it, expect, vi, beforeEach } from "vitest";
import { getShop, ApiError, setAccessCode } from "../api.js";

beforeEach(() => {
  const store = {};
  vi.stubGlobal("localStorage", { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } });
});

describe("api.getShop", () => {
  it("sends X-Access-Code header", async () => {
    setAccessCode("abc");
    const f = vi.fn(async () => new Response(JSON.stringify({ daily: [] })));
    vi.stubGlobal("fetch", f);
    await getShop("main");
    expect(f.mock.calls[0][1].headers["X-Access-Code"]).toBe("abc");
  });
  it("throws ApiError session_expired on 401 body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "session_expired" }), { status: 401 })));
    await expect(getShop()).rejects.toMatchObject({ status: 401, code: "session_expired" });
    await expect(getShop()).rejects.toBeInstanceOf(ApiError);
  });
});

import { getAccountId, setAccountId } from "../api.js";
describe("account selection", () => {
  it("defaults to main and sends the chosen account on requests", async () => {
    expect(getAccountId()).toBe("main");
    setAccountId("alt");
    const f = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", f);
    await getShop();
    expect(String(f.mock.calls[0][0])).toContain("account=alt");
  });
});
