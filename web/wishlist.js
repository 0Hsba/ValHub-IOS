const KEY = "wishlist";

// [{ id: skinUuid, name, icon }] kept on the phone only.
export function getWishlist() {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
const save = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } };
export const isWished = (id) => getWishlist().some((x) => String(x.id).toLowerCase() === String(id).toLowerCase());
// Adds or removes a skin; returns true when it is now on the list.
export function toggleWish(item) {
  const list = getWishlist();
  const i = list.findIndex((x) => String(x.id).toLowerCase() === String(item.id).toLowerCase());
  if (i >= 0) { list.splice(i, 1); save(list); return false; }
  save([...list, { id: item.id, name: item.name, icon: item.icon ?? "" }]);
  return true;
}
