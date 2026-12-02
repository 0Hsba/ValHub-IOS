const memo = (fn) => { let p; return () => (p ??= fn().catch((e) => { p = undefined; throw e; })); };
const api = (path) => fetch(`https://valorant-api.com/v1/${path}`).then((r) => r.json()).then((j) => j.data);

const tiers = memo(async () => {
  const eps = await api("competitivetiers?language=en-US");
  return Object.fromEntries(eps[eps.length - 1].tiers.map((t) => [t.tier, { name: t.tierName, icon: t.largeIcon }]));
});
const maps = memo(async () => Object.fromEntries((await api("maps?language=en-US")).map((m) => [m.mapUrl, { name: m.displayName, icon: m.listViewIcon }])));
const agents = memo(async () => Object.fromEntries((await api("agents?isPlayableCharacter=true&language=en-US")).map((a) => [a.uuid.toLowerCase(), { name: a.displayName, icon: a.displayIcon }])));

const safe = async (get, key, fallback) => { try { return (await get())[key] ?? fallback; } catch { return fallback; } };
export const getTiers = () => tiers().catch(() => ({}));
export const resolveTier = (t) => safe(tiers, t, { name: t === 0 ? "Unranked" : `Rank ${t}`, icon: "" });
export const resolveMap = (url) => safe(maps, url, { name: "Unknown map", icon: "" });
export const resolveAgent = (id) => safe(agents, String(id).toLowerCase(), { name: "Agent", icon: "" });

const contractDefs = memo(() => api("contracts?language=en-US"));
const seasons = memo(() => api("seasons"));
const missionDefs = memo(async () => Object.fromEntries((await api("missions?language=en-US")).map((m) => [m.uuid.toLowerCase(), m])));
export const getContractDefs = () => contractDefs().catch(() => []);
export const getSeasons = () => seasons().catch(() => []);
export const resolveMission = async (id) => { try { return (await missionDefs())[String(id).toLowerCase()] ?? null; } catch { return null; } };

const tiersMemo = memo(async () => Object.fromEntries((await api("contenttiers?language=en-US")).map((t) => [t.uuid.toLowerCase(), t.displayName])));
export const getContentTiers = () => tiersMemo().catch(() => ({}));
const weaponsMemo = memo(() => api("weapons?language=en-US"));
const buddiesMemo = memo(() => api("buddies?language=en-US"));
export const getWeapons = () => weaponsMemo().catch(() => []);
export const getBuddies = () => buddiesMemo().catch(() => []);

export const getAgentList = () => agents().then((m) => Object.entries(m).map(([uuid, a]) => ({ uuid, ...a }))).catch(() => []);

// ---- Any collectible (store accessories, battle pass rewards) -> { name, icon, label }
const KINDS = {
  skin: { path: "weapons/skinlevels", label: "Weapon skin" },
  charm: { path: "buddies/levels", label: "Buddy" },
  spray: { path: "sprays", label: "Spray" },
  card: { path: "playercards", label: "Player card" },
  title: { path: "playertitles", label: "Title" },
  currency: { path: "currencies", label: "Currency" },
};
// Names used by the contracts data (battle pass) and by the store (item type ids).
const REWARD_TYPE = { EquippableSkinLevel: "skin", EquippableCharmLevel: "charm", Spray: "spray", PlayerCard: "card", Title: "title", Currency: "currency" };
const ITEM_TYPE = {
  "e7c63390-eda7-46e0-bb7a-a6abdacd2433": "skin",
  "dd3bf334-87f3-40bd-b043-682a57a8dc3a": "charm",
  "d5f120f8-ff8c-4aac-92ea-f2b5acbe9475": "spray",
  "3f296c07-64c3-494c-923b-fe692a4fa1bd": "card",
  "de7caa6b-adf7-4588-bbd1-143831e786c6": "title",
};
export const kindOfReward = (type) => REWARD_TYPE[type] ?? null;
export const kindOfItemType = (id) => ITEM_TYPE[String(id).toLowerCase()] ?? null;

const itemCache = new Map();
export function resolveItem(kind, id) {
  const def = KINDS[kind];
  const fallback = { name: def?.label ?? "Item", icon: "", label: def?.label ?? "Item" };
  if (!def || !id) return Promise.resolve(fallback);
  const key = `${kind}:${String(id).toLowerCase()}`;
  if (!itemCache.has(key)) {
    itemCache.set(key, fetch(`https://valorant-api.com/v1/${def.path}/${id}?language=en-US`)
      .then((r) => r.json())
      .then((j) => {
        const d = j.data;
        if (!d) return fallback;
        return { name: d.displayName ?? d.titleText ?? fallback.name, icon: d.displayIcon ?? d.fullTransparentIcon ?? d.smallArt ?? "", big: d.largeArt ?? d.fullTransparentIcon ?? d.animationGif ?? d.displayIcon ?? d.smallArt ?? "", video: d.streamedVideo ?? "", label: def.label };
      })
      .catch(() => fallback));
  }
  return itemCache.get(key);
}
