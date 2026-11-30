#!/usr/bin/env node
// Sign in on Riot's official page in a browser window; the session is sent to YOUR Worker.
// No password is typed here, no cookie is copied by hand.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { captureCookies, findBrowser } from "./lib/browserLogin.mjs";
import { buildPayload } from "./lib/payload.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []),
);
const CONF = join(homedir(), ".valhub.json");
const saved = existsSync(CONF) ? JSON.parse(readFileSync(CONF, "utf8")) : {};

function ask(q, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
  return new Promise((res) => rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write("\n"); res(a.trim()); }));
}

const worker = (args.worker ?? saved.worker ?? await ask("Your Worker URL (https://valhub.xxx.workers.dev): ")).replace(/\/$/, "");
const code = args.code ?? saved.code ?? await ask("Your access code (hidden): ", true);
const id = args.id ?? "main", region = args.region ?? "eu", shard = args.shard ?? "eu";
const label = args.label ?? (id === "main" ? "Main" : id);

const browserPath = findBrowser();
if (!browserPath) { console.error("Couldn't find Chrome or Edge. Install one, or set VALHUB_BROWSER to its .exe path."); process.exit(1); }

console.log("A browser window opens on Riot's official sign-in page.\nSign in there and tick “Stay signed in”. Don't click Log out afterwards.\n");
let cookies;
try { cookies = await captureCookies({ browserPath, log: console.log }); }
catch (e) {
  console.error(e.message === "window_closed" ? "The window was closed before you finished signing in. Run it again."
    : e.message === "timeout" ? "Timed out waiting for the sign-in (10 min). Run it again." : `Failed: ${e.message}`);
  process.exit(1);
}
if (!cookies.ssid) { console.error("Signed in, but Riot didn't give a session cookie (was “Stay signed in” ticked?). Run it again."); process.exit(1); }

const res = await fetch(`${worker}/session/${id}`, {
  method: "PUT", headers: { "X-Access-Code": code, "Content-Type": "application/json" },
  body: JSON.stringify(buildPayload({ cookies }, region, shard, label)),
});
if (res.status === 401) { console.error("The Worker rejected the access code. Run again with --code \"...\"."); process.exit(1); }
if (res.status === 409) { console.error("Limit of 5 accounts reached."); process.exit(1); }
if (res.status !== 204) { console.error(`Failed: HTTP ${res.status}`); process.exit(1); }
writeFileSync(CONF, JSON.stringify({ worker, code }), "utf8");

// Check the session really works on Riot's side.
const t = await fetch(`${worker}/rank?account=${id}`, { headers: { "X-Access-Code": code } });
if (t.ok) console.log("\nDone. Your Riot session is connected. You can open the app.");
else {
  const b = await t.json().catch(() => ({}));
  console.log(`\nSession saved, but the first check failed (HTTP ${t.status}${b.where ? ` on ${b.where}` : ""}${b.error ? `, ${b.error}` : ""}). Send me this line.`);
}
