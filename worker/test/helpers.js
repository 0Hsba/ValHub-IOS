export function fakeKV() {
  const m = new Map();
  return {
    get: async (k) => m.get(k) ?? null,
    put: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  };
}
export const env = () => ({ ACCESS_CODE: "secret", ACCOUNTS: fakeKV() });

import { vi } from "vitest";
// Simule l'auth Riot + délègue le reste à `handler(url)`.
export function riotMock(handler) {
  return vi.fn(async (u) => {
    u = String(u);
    const j = (b) => new Response(JSON.stringify(b));
    if (u.includes("valorant-api")) return j({ data: { riotClientVersion: "v" } });
    if (u.includes("/authorize")) return new Response(null, { status: 303, headers: { location: "https://p.com/#access_token=AT&expires_in=3600" } });
    if (u.includes("entitlements.auth.riotgames.com")) return j({ entitlements_token: "E" });
    if (u.includes("userinfo")) return j({ sub: "PUUID" });
    return handler(u, j);
  });
}
