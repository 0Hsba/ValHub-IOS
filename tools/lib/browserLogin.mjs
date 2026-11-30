import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const AUTH_URL =
  "https://auth.riotgames.com/authorize?redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in" +
  "&client_id=play-valorant-web-prod&response_type=token%20id_token&scope=account%20openid&nonce=1";
// Riot may insert a locale (/de-de/opt_in); the page itself can even be a 404, only the address matters.
export const DONE_PREFIX = /^https:\/\/playvalorant\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?opt_in/i;

// Chrome (or Edge) as installed on Windows / macOS / Linux.
export function findBrowser(env = process.env, exists = existsSync) {
  const c = [
    env.VALHUB_BROWSER,
    env.PROGRAMFILES && join(env.PROGRAMFILES, "Google", "Chrome", "Application", "chrome.exe"),
    env["PROGRAMFILES(X86)"] && join(env["PROGRAMFILES(X86)"], "Google", "Chrome", "Application", "chrome.exe"),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
    env.PROGRAMFILES && join(env.PROGRAMFILES, "Microsoft", "Edge", "Application", "msedge.exe"),
    env["PROGRAMFILES(X86)"] && join(env["PROGRAMFILES(X86)"], "Microsoft", "Edge", "Application", "msedge.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return c.find((p) => exists(p)) ?? null;
}

// Keep the cookies of the Riot sign-on domain; the most specific domain wins on duplicates.
export function pickCookies(all, domainPart = "riotgames.com") {
  const out = {};
  const rank = (c) => (String(c.domain).replace(/^\./, "").startsWith("auth.") ? 2 : 1);
  for (const c of all.filter((x) => String(x.domain).includes(domainPart)).sort((a, b) => rank(a) - rank(b))) out[c.name] = c.value;
  return out;
}

export const isDone = (url, done) => (done instanceof RegExp ? done.test(url) : url.startsWith(done));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = async (url) => { try { return await (await fetch(url)).json(); } catch { return null; } };

async function cdp(wsUrl, method) {
  const WS = globalThis.WebSocket ?? (await import("ws")).default;
  return new Promise((resolve, reject) => {
    const ws = new WS(wsUrl);
    const on = (ev, fn) => (ws.addEventListener ? ws.addEventListener(ev, fn) : ws.on(ev, fn));
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error("devtools timeout")); }, 15000);
    on("open", () => ws.send(JSON.stringify({ id: 1, method })));
    on("message", (m) => {
      const msg = JSON.parse(String(m.data ?? m));
      if (msg.id === 1) { clearTimeout(timer); try { ws.close(); } catch {} msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); }
    });
    on("error", (e) => { clearTimeout(timer); reject(e.error ?? e); });
  });
}

// Opens the official Riot sign-in page in a clean browser window, waits until the user
// has signed in, then reads the session cookies. The password never touches this script.
export async function captureCookies({ browserPath, authUrl = AUTH_URL, donePrefix = DONE_PREFIX, cookieDomain = "riotgames.com",
  headless = false, timeoutMs = 10 * 60_000, port = 9333 + Math.floor(Math.random() * 500), log = () => {} } = {}) {
  if (!browserPath) throw new Error("no_browser");
  const dir = mkdtempSync(join(tmpdir(), "valhub-login-"));
  const args = [`--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check",
    "--window-size=520,880", ...(headless ? ["--headless=new", "--no-sandbox"] : []), authUrl];
  const child = spawn(browserPath, args, { stdio: "ignore" });
  let exited = false; child.on("exit", () => { exited = true; });
  try {
    const t0 = Date.now();
    for (;;) {
      if (exited) throw new Error("window_closed");
      if (Date.now() - t0 > timeoutMs) throw new Error("timeout");
      const tabs = await getJson(`http://127.0.0.1:${port}/json/list`);
      if (tabs?.some((t) => t.type === "page" && isDone(String(t.url), donePrefix))) break;
      await sleep(500);
    }
    log("Signed in, reading the session…");
    const ver = await getJson(`http://127.0.0.1:${port}/json/version`);
    const { cookies } = await cdp(ver.webSocketDebuggerUrl, "Storage.getCookies");
    const picked = pickCookies(cookies, cookieDomain);
    try { await cdp(ver.webSocketDebuggerUrl, "Browser.close"); } catch { /* already closing */ }
    return picked;
  } finally {
    if (!exited) child.kill();
    await sleep(500);
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* temp dir, harmless */ }
  }
}
