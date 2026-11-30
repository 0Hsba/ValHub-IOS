#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSettings } from "./lib/parseSettings.mjs";
import { buildPayload } from "./lib/payload.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []),
);
const { worker, code, id = "main", region = "eu", shard = "eu", label } = args;
if (!worker || !code) {
  console.error("Usage: node push-session.mjs --worker <url> --code <code> [--id main] [--label Nom] [--region eu] [--shard eu] [--file <yaml> | --ssid <cookie> [--tdid ..] [--csid ..] [--clid ..]]");
  process.exit(1);
}
const file = args.file ?? join(process.env.LOCALAPPDATA ?? "", "Riot Games", "Riot Client", "Data", "RiotGamesPrivateSettings.yaml");
let settings;
try {
  if (args.ssid) {
    settings = { cookies: { ssid: args.ssid, ...(args.tdid ? { tdid: args.tdid } : {}), ...(args.csid ? { csid: args.csid } : {}), ...(args.clid ? { clid: args.clid } : {}) } };
  } else settings = parseSettings(readFileSync(file, "utf8"));
} catch (e) {
  console.error(e.message === "no_ssid"
    ? "No session found: use login.cmd instead (it signs in on Riot's official page and handles everything)."
    : `Can't read ${file}: ${e.message}`);
  process.exit(1);
}
const res = await fetch(`${worker.replace(/\/$/, "")}/session/${id}`, {
  method: "PUT",
  headers: { "X-Access-Code": code, "Content-Type": "application/json" },
  body: JSON.stringify(buildPayload(settings, region, shard, label)),
});
console.log(res.status === 204 ? "Session sent to the server."
  : res.status === 409 ? "Limit of 5 accounts reached." : `Failed: HTTP ${res.status}`);
process.exit(res.status === 204 ? 0 : 1);
