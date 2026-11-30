import { it, expect } from "vitest";
import { createServer } from "node:http";
import { pickCookies, findBrowser, captureCookies, isDone, DONE_PREFIX } from "../lib/browserLogin.mjs";

it("pickCookies keeps Riot cookies and lets auth.riotgames.com win on duplicates", () => {
  const all = [
    { name: "ssid", value: "root", domain: ".riotgames.com" },
    { name: "ssid", value: "auth", domain: "auth.riotgames.com" },
    { name: "tdid", value: "t", domain: ".riotgames.com" },
    { name: "other", value: "x", domain: "example.com" },
  ];
  expect(pickCookies(all)).toEqual({ ssid: "auth", tdid: "t" });
});

it("findBrowser prefers VALHUB_BROWSER, then Chrome, then Edge, and returns null if none", () => {
  const exists = (set) => (p) => set.includes(p);
  expect(findBrowser({ VALHUB_BROWSER: "/x/b" }, exists(["/x/b"]))).toBe("/x/b");
  expect(findBrowser({ PROGRAMFILES: "C:\\PF" }, (p) => p.includes("msedge"))).toContain("msedge.exe");
  expect(findBrowser({ PROGRAMFILES: "C:\\PF" }, (p) => p.includes("chrome.exe"))).toContain("chrome.exe");
  expect(findBrowser({}, () => false)).toBeNull();
});

const browser = findBrowser();
it.skipIf(!browser)("captureCookies waits for the done URL and returns HttpOnly cookies", async () => {
  const srv = createServer((req, res) => {
    if (req.url.startsWith("/auth")) {
      res.writeHead(302, { "Set-Cookie": ["ssid=SSIDVAL; HttpOnly; Path=/", "tdid=TDIDVAL; Path=/"], Location: "/done#access_token=x" });
      res.end();
    } else { res.writeHead(200, { "Content-Type": "text/html" }); res.end("ok"); }
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const p = srv.address().port;
  try {
    const c = await captureCookies({ browserPath: browser, authUrl: `http://127.0.0.1:${p}/auth`, donePrefix: `http://127.0.0.1:${p}/done`, cookieDomain: "127.0.0.1", headless: true, timeoutMs: 30000 });
    expect(c).toEqual({ ssid: "SSIDVAL", tdid: "TDIDVAL" });
  } finally { srv.close(); }
}, 40000);

it("captureCookies fails clearly without a browser", async () => {
  await expect(captureCookies({ browserPath: null })).rejects.toThrow("no_browser");
});

it("isDone recognises the Riot redirect with or without a locale, and nothing else", () => {
  expect(isDone("https://playvalorant.com/opt_in#access_token=x", DONE_PREFIX)).toBe(true);
  expect(isDone("https://playvalorant.com/de-de/opt_in#access_token=x", DONE_PREFIX)).toBe(true);
  expect(isDone("https://playvalorant.com/fr/opt_in", DONE_PREFIX)).toBe(true);
  expect(isDone("https://auth.riotgames.com/authorize?x=https://playvalorant.com/opt_in", DONE_PREFIX)).toBe(false);
  expect(isDone("https://playvalorant.com/en-us/news", DONE_PREFIX)).toBe(false);
});
