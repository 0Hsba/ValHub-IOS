import { pd } from "./riot.js";

const VP = "85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741";
let cache = null; // { at, prices }
const TTL = 60 * 60 * 1000;
export const _resetPrices = () => { cache = null; };

// Store offers -> { itemId: vpCost } (only offers paid in VP).
export function normalizeOffers(raw) {
  const prices = {};
  for (const o of raw.Offers ?? []) {
    const cost = o.Cost?.[VP];
    if (!cost) continue;
    const id = o.Rewards?.[0]?.ItemID ?? o.OfferID;
    if (id) prices[String(id).toLowerCase()] = cost;
  }
  return prices;
}

export async function getPrices(env, accountId) {
  if (cache && Date.now() - cache.at < TTL) return { prices: cache.prices };
  const prices = normalizeOffers(await pd(env, accountId, "/store/v1/offers/"));
  cache = { at: Date.now(), prices };
  return { prices };
}
