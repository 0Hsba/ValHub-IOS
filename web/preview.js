import { isWished, toggleWish } from "./wishlist.js";
import { getWeapons, resolveItem, kindOfItemType } from "./assets.js";

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const lc = (x) => String(x).toLowerCase();

// Big picture that falls through a list of candidate URLs when one 404s.
function bigImage(urls) {
  const list = [].concat(urls).filter(Boolean);
  const img = el("img", { className: "pv-img", alt: "" });
  let i = 0;
  const set = (l) => { list.splice(0, list.length, ...l.filter(Boolean)); i = 0; if (list.length) img.src = list[0]; else img.removeAttribute("src"); };
  img.onerror = () => { i++; if (i < list.length) img.src = list[i]; else img.removeAttribute("src"); };
  if (list.length) img.src = list[0];
  return Object.assign(img, { set });
}

export function closePreview() { document.getElementById("preview")?.remove(); document.body.classList.remove("noscroll"); }

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function open(title, subtitle, content) {
  closePreview();
  const sheet = el("div", { className: "pv-sheet", onclick: (e) => e.stopPropagation() },
    el("button", { className: "pv-close", textContent: "✕", onclick: closePreview, ariaLabel: "Close" }),
    el("h2", { className: "pv-title", textContent: title }), subtitle ? el("div", { className: "price", innerHTML: subtitle }) : "", ...content);
  const wrap = el("div", { id: "preview", className: "pv-back", onclick: closePreview }, sheet);
  document.body.append(wrap);
  document.body.classList.add("noscroll");
  return sheet;
}

// Find the skin (and its weapon) a skin-level id belongs to.
export async function findSkin(levelId) {
  for (const w of await getWeapons()) {
    for (const s of w.skins ?? []) if ((s.levels ?? []).some((l) => lc(l.uuid) === lc(levelId))) return { weapon: w, skin: s };
  }
  return null;
}

// Preview of a weapon skin offered in the store: every level (with its video) and every variant.
export async function previewSkin(levelId, name, priceHtml) {
  const hit = await findSkin(levelId);
  if (!hit) return previewItem({ name, big: "" }, priceHtml);
  const { weapon, skin } = hit;
  const img = bigImage([skin.chromas?.[0]?.fullRender, skin.displayIcon, ...(skin.levels ?? []).map((l) => l.displayIcon), weapon.displayIcon]);
  const media = el("div", { className: "pv-media" }, img);
  const showVideo = (url) => {
    media.replaceChildren(url ? el("video", { src: url, controls: true, autoplay: true, muted: true, loop: true, playsInline: true, className: "pv-img" }) : img);
  };
  const content = [media];
  const levels = (skin.levels ?? []).filter((l) => l.streamedVideo || l.displayIcon);
  if (levels.length > 1 || levels.some((l) => l.streamedVideo)) {
    content.push(el("h3", { textContent: "Levels" }),
      el("div", { className: "pv-row" }, ...(skin.levels ?? []).map((l, i) => el("button", { className: "pv-chip", textContent: `Lv ${i + 1}${l.streamedVideo ? " ▶" : ""}`,
        onclick: () => { if (l.streamedVideo) showVideo(l.streamedVideo); else { showVideo(""); img.set([l.displayIcon, skin.displayIcon, weapon.displayIcon]); } } }))));
  }
  const chromas = (skin.chromas ?? []).filter((c) => c.fullRender || c.displayIcon);
  if (chromas.length > 1) {
    content.push(el("h3", { textContent: "Variants" }),
      el("div", { className: "pv-row" }, ...chromas.map((c) => el("img", { className: "swatch", src: c.swatch ?? c.displayIcon ?? c.fullRender, alt: c.displayName ?? "",
        onclick: () => { if (c.streamedVideo) showVideo(c.streamedVideo); else { showVideo(""); img.set([c.fullRender, c.displayIcon, skin.displayIcon, weapon.displayIcon]); } } }))));
  }
  const wish = el("button", { className: "pv-chip" });
  const paint = () => { wish.textContent = isWished(skin.uuid) ? "★ On your wishlist" : "☆ Add to wishlist"; };
  wish.onclick = () => { toggleWish({ id: skin.uuid, name: skin.displayName, icon: skin.displayIcon ?? skin.levels?.[0]?.displayIcon ?? weapon.displayIcon }); paint(); };
  paint();
  content.push(el("div", { className: "pv-row" }, wish));
  open(skin.displayName ?? name, `${esc(weapon.displayName)}${priceHtml ? " · " + priceHtml : ""}`, content);
}

// Generic item: buddy, spray, player card, title, bundle…
export function previewItem(info, priceHtml, extra = "") {
  const img = bigImage([info.big, info.icon]);
  const content = [el("div", { className: "pv-media" }, info.video ? el("video", { src: info.video, controls: true, autoplay: true, muted: true, loop: true, playsInline: true, className: "pv-img" }) : img)];
  if (!info.big && !info.icon && !info.video) content[0] = el("div", { className: "noicon", textContent: info.label ?? "No preview" });
  open(info.name, [esc(info.label), esc(extra), priceHtml].filter(Boolean).join(" · "), content);
}

export { resolveItem, kindOfItemType };
