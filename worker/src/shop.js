import { getTokens } from "./riotAuth.js";
import { riotHeaders, upstreamError } from "./riot.js";
import { recordShop } from "./history.js";

const VP = "85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741";
const KC = "85ca954a-41f2-ce94-9b45-8ca3dd39a00d"; // Kingdom Credits
const vp = (cost) => (cost && cost[VP]) ?? Object.values(cost ?? {})[0] ?? 0;
const kc = (cost) => (cost && cost[KC]) ?? Object.values(cost ?? {})[0] ?? 0;

export function normalizeStorefront(raw) {
  const panel = raw.SkinsPanelLayout ?? {};
  const daily = (panel.SingleItemStoreOffers ?? []).map((o) => ({
    offerId: o.OfferID, cost: vp(o.Cost),
  }));
  const bundles = (raw.FeaturedBundle?.Bundles ?? []).map((b) => ({
    id: b.DataAssetID ?? b.ID, endsInSeconds: b.DurationRemainingInSeconds ?? 0,
  }));
  const bonus = raw.BonusStore;
  const nightMarket = bonus
    ? (bonus.BonusStoreOffers ?? []).map((b) => ({
        offerId: b.Offer.OfferID,
        cost: vp(b.Offer.Cost),
        discountedCost: vp(b.DiscountCosts),
        discountPercent: b.DiscountPercent,
      }))
    : null;
  const acc = raw.AccessoryStore;
  const accessories = (acc?.AccessoryStoreOffers ?? []).map((o) => {
    const reward = o.Offer?.Rewards?.[0] ?? {};
    return {
      offerId: o.Offer?.OfferID, itemTypeId: reward.ItemTypeID, itemId: reward.ItemID,
      quantity: reward.Quantity ?? 1, cost: kc(o.Offer?.Cost),
    };
  }).filter((a) => a.itemId);
  return {
    daily,
    dailyEndsInSeconds: panel.SingleItemOffersRemainingDurationInSeconds ?? 0,
    bundles,
    nightMarket,
    nightMarketEndsInSeconds: bonus ? bonus.BonusStoreRemainingDurationInSeconds ?? 0 : null,
    accessories,
    accessoriesEndInSeconds: acc?.AccessoryStoreRemainingDurationInSeconds ?? 0,
    fetchedAt: Date.now(),
  };
}

export async function getShop(env, accountId) {
  const t = await getTokens(env, accountId);
  const headers = riotHeaders(t);
  const url = `https://pd.${t.shard}.a.pvp.net/store/%V%/storefront/${t.puuid}`;
  let res = await fetch(url.replace("%V%", "v3"), { method: "POST", headers, body: "{}" });
  if (res.status === 404 || res.status === 410) {
    res = await fetch(url.replace("%V%", "v2"), { headers });
  }
  if (!res.ok) throw upstreamError(res.status, "/store/storefront");
  const shop = normalizeStorefront(await res.json());
  await recordShop(env, accountId, shop);
  return shop;
}
