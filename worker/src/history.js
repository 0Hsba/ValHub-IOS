import { slimMatch } from "./matches.js";

const MAX = 100;
const key = (accountId) => `history:${accountId}`;

// Newest first, no duplicates, capped.
export function mergeHistory(old, fresh, max = MAX) {
  const byId = new Map();
  for (const m of [...fresh, ...old]) if (m.id && !byId.has(m.id)) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, max);
}

export async function loadHistory(env, accountId) {
  try { return (await env.ACCOUNTS.get(key(accountId), "json")) ?? []; } catch { return []; }
}

// Adds freshly fetched matches to the stored history and returns the merged list.
export async function updateHistory(env, accountId, matches) {
  const merged = mergeHistory(await loadHistory(env, accountId), matches.map(slimMatch));
  try { await env.ACCOUNTS.put(key(accountId), JSON.stringify(merged)); } catch { /* keep going without storage */ }
  return merged;
}

// ---- Skins that showed up in the daily shop, one entry per day (newest first, 60 days).
const shopKey = (accountId) => `shophist:${accountId}`;
export function mergeShopDay(list, day, offerIds, max = 60) {
  if (!offerIds.length) return list;
  const rest = list.filter((x) => x.day !== day);
  return [{ day, offers: offerIds }, ...rest].sort((a, b) => b.day.localeCompare(a.day)).slice(0, max);
}
export async function loadShopHistory(env, accountId) {
  try { return (await env.ACCOUNTS.get(shopKey(accountId), "json")) ?? []; } catch { return []; }
}
export async function recordShop(env, accountId, shop, now = Date.now()) {
  try {
    const day = new Date(now).toISOString().slice(0, 10);
    const next = mergeShopDay(await loadShopHistory(env, accountId), day, (shop.daily ?? []).map((o) => o.offerId));
    await env.ACCOUNTS.put(shopKey(accountId), JSON.stringify(next));
  } catch { /* history is a bonus, never fail the shop */ }
}
