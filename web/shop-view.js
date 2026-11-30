import { resolveItem, kindOfItemType } from "./assets.js";
import { previewSkin, previewItem } from "./preview.js";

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

// Fills `root` with the list for the requested tab.
export function renderShop(root, shop, tab) {
  root.replaceChildren();
  const list = document.createElement("div");
  list.className = tab === "bundles" ? "grid" : "grid two";
  if (tab === "daily") shop.daily.forEach((o) => { const p = `<span class="vp">${fmt(o.cost)}</span>`; list.append(card(resolveSkin(o.offerId), p, null, null, (i) => previewSkin(o.offerId, i.name, p))); });
  if (tab === "bundles") shop.bundles.forEach((b) => list.append(card(resolveBundle(b.id), `Featured bundle · ${formatCountdown(b.endsInSeconds)}`, null, null, (i) => previewItem({ ...i, big: i.icon, label: "Bundle" }, `Ends in ${formatCountdown(b.endsInSeconds)}`))));
  if (tab === "night" && shop.nightMarket) {
    shop.nightMarket.forEach((o) => { const p = `<s>${fmt(o.cost)}</s> <span class="vp">${fmt(o.discountedCost)}</span>`;
      list.append(card(resolveSkin(o.offerId), p, `-${o.discountPercent}%`, null, (i) => previewSkin(o.offerId, i.name, p))); });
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
}
