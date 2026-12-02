import { resolveItem, kindOfItemType } from "./assets.js";
import { previewSkin, previewItem, findSkin } from "./preview.js";
import { getWishlist, isWished, toggleWish } from "./wishlist.js";
import { getShopHistory } from "./api.js";
import { shareWishlist } from "./share.js";

const pad = (n) => String(n).padStart(2, "0");

export function formatCountdown(seconds) {
  const s = Math.floor(seconds);
  if (!(s > 0)) return "00:00";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}h ${pad(m)}m ${pad(sec)}s`;
}

const skinCache = new Map();
export function resolveSkin(offerId) {
  if (!skinCache.has(offerId)) {
    skinCache.set(offerId, fetch(`https://valorant-api.com/v1/weapons/skinlevels/${offerId}?language=en-US`)
      .then((r) => r.json()).then((j) => ({ name: j.data.displayName, icon: j.data.displayIcon }))
      .catch(() => ({ name: "Unknown skin", icon: "" })));
  }
  return skinCache.get(offerId);
}
const bundleCache = new Map();
export function resolveBundle(id) {
  if (!bundleCache.has(id)) {
    bundleCache.set(id, fetch(`https://valorant-api.com/v1/bundles/${id}?language=en-US`)
      .then((r) => r.json()).then((j) => ({ name: j.data.displayName, icon: j.data.displayIcon }))
      .catch(() => ({ name: "Bundle", icon: "" })));
  }
  return bundleCache.get(id);
}

const fmt = (n) => Number(n).toLocaleString("en-US");

function card(info, priceHtml, tag, sub, onOpen) {
  const el = document.createElement("div");
  el.className = "card tap";
  if (onOpen) el.onclick = () => info.then((i) => onOpen(i));
  const img = document.createElement("img");
  img.alt = ""; img.loading = "lazy";
  const name = document.createElement("div"); name.className = "name";
  const price = document.createElement("div"); price.className = "price"; price.innerHTML = priceHtml;
  el.append(img, name);
  if (sub) { const kind = document.createElement("div"); kind.className = "price"; el.append(kind); sub(kind); }
  el.append(price);
  if (tag) { const t = document.createElement("span"); t.className = "tag"; t.textContent = tag; el.append(t); }
  info.then((i) => {
    name.textContent = i.name;
    if (i.icon) img.src = i.icon;
    else if (i.label) img.replaceWith(Object.assign(document.createElement("div"), { className: "noicon", textContent: i.label })); // e.g. titles have no picture
  });
  return el;
}

// Marks the cards of wishlisted skins and shows a banner when one is on sale.
function markWished(root, cards) {
  let found = 0;
  Promise.all(cards.map(async ({ node, offerId }) => {
    const hit = await findSkin(offerId);
    if (hit && isWished(hit.skin.uuid)) {
      found++;
      node.classList.add("wished");
      node.append(Object.assign(document.createElement("span"), { className: "tag next", textContent: "★ Wishlist" }));
    }
  })).then(() => {
    if (found) root.prepend(Object.assign(document.createElement("div"), { className: "notice good", textContent: `★ ${found === 1 ? "A skin" : found + " skins"} from your wishlist ${found === 1 ? "is" : "are"} in the shop right now!` }));
  });
}

// Daily shops seen so far (the server keeps one entry per day that you opened the shop).
async function renderShopHistory(root) {
  root.append(Object.assign(document.createElement("div"), { className: "notice", textContent: "Loading…" }));
  let days;
  try { days = (await getShopHistory()).days ?? []; } catch { root.replaceChildren(Object.assign(document.createElement("div"), { className: "notice", textContent: "Couldn't load the shop history." })); return; }
  if (!days.length) { root.replaceChildren(Object.assign(document.createElement("div"), { className: "notice", textContent: "Nothing yet: each day you open the shop is kept here." })); return; }
  root.replaceChildren();
  for (const d of days.slice(0, 14)) {
    const h = document.createElement("h2"); h.textContent = new Date(d.day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const list = document.createElement("div"); list.className = "grid two";
    d.offers.forEach((id) => list.append(card(resolveSkin(id), "", null, null, (i) => previewSkin(id, i.name, ""))));
    root.append(h, list);
  }
}

// Fills `root` with the list for the requested tab.
export function renderShop(root, shop, tab) {
  root.replaceChildren();
  if (tab === "history") { renderShopHistory(root); return; }
  if (tab !== "wishlist") {
    const q = document.createElement("input");
    Object.assign(q, { type: "search", placeholder: "Search this tab…", className: "search" });
    q.oninput = () => root.querySelectorAll(".grid > .card").forEach((c) => { c.hidden = !!q.value && !(c.querySelector(".name")?.textContent ?? "").toLowerCase().includes(q.value.toLowerCase()); });
    root.append(q);
  }
  const list = document.createElement("div");
  list.className = tab === "bundles" ? "grid" : "grid two";
  if (tab === "wishlist") {
    const items = getWishlist();
    if (!items.length) { root.append(Object.assign(document.createElement("div"), { className: "notice", textContent: "Your wishlist is empty. Open a skin in the shop and tap “Add to wishlist”: you'll see a star on it whenever it is on sale." })); return; }
    const sh = document.createElement("button"); sh.className = "pv-chip"; sh.textContent = "Share my wishlist";
    sh.onclick = async () => { try { await shareWishlist(items); } catch { /* cancelled */ } };
    const bar = Object.assign(document.createElement("div"), { className: "pv-row", style: "margin-bottom:10px" });
    bar.append(sh); root.append(bar);
    items.forEach((w) => {
      const c = card(Promise.resolve({ name: w.name, icon: w.icon }), "Tap to remove", null, null, () => { toggleWish(w); renderShop(root, shop, tab); });
      list.append(c);
    });
    root.append(list);
    return;
  }
  const skinCards = [];
  if (tab === "daily") shop.daily.forEach((o) => { const p = `<span class="vp">${fmt(o.cost)}</span>`; const c = card(resolveSkin(o.offerId), p, null, null, (i) => previewSkin(o.offerId, i.name, p)); skinCards.push({ node: c, offerId: o.offerId }); list.append(c); });
  if (tab === "bundles") shop.bundles.forEach((b) => list.append(card(resolveBundle(b.id), `Featured bundle · ${formatCountdown(b.endsInSeconds)}`, null, null, (i) => previewItem({ ...i, big: i.icon, label: "Bundle" }, `Ends in ${formatCountdown(b.endsInSeconds)}`))));
  if (tab === "night" && shop.nightMarket) {
    shop.nightMarket.forEach((o) => { const p = `<s>${fmt(o.cost)}</s> <span class="vp">${fmt(o.discountedCost)}</span>`;
      const c = card(resolveSkin(o.offerId), p, `-${o.discountPercent}%`, null, (i) => previewSkin(o.offerId, i.name, p)); skinCards.push({ node: c, offerId: o.offerId }); list.append(c); });
  }
  if (tab === "accessories") {
    if (!shop.accessories?.length) { root.append(Object.assign(document.createElement("div"), { className: "notice", textContent: "No accessory offers right now." })); return; }
    shop.accessories.forEach((a) => {
      const info = resolveItem(kindOfItemType(a.itemTypeId), a.itemId);
      list.append(card(info, `<span class="kc">${fmt(a.cost)}</span>`, null,
        (n) => info.then((i) => { n.textContent = a.quantity > 1 ? `${i.label} ×${a.quantity}` : i.label; }),
        (i) => previewItem(i, `<span class="kc">${fmt(a.cost)}</span>`)));
    });
  }
  root.append(list);
  if (skinCards.length && getWishlist().length) markWished(root, skinCards);
}
