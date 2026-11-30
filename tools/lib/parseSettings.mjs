import { parse } from "yaml";

// Cherche récursivement un tableau d'objets {name, value} (liste de cookies).
function findCookieArray(node) {
  if (Array.isArray(node)) {
    if (node.length && node.every((c) => c && typeof c === "object" && "name" in c && "value" in c)) return node;
    for (const x of node) { const r = findCookieArray(x); if (r) return r; }
  } else if (node && typeof node === "object") {
    for (const v of Object.values(node)) { const r = findCookieArray(v); if (r) return r; }
  }
  return null;
}

export function parseSettings(yamlText) {
  const list = findCookieArray(parse(yamlText)) ?? [];
  const cookies = {};
  for (const c of list) cookies[String(c.name)] = String(c.value);
  if (!cookies.ssid) throw new Error("no_ssid");
  return { cookies };
}
