import { getWeapons, getBuddies, getContentTiers } from "./assets.js";
import { getFavWeapons, toggleFavWeapon, getPresets, savePreset, deletePreset } from "./prefs.js";

const lc = (x) => String(x).toLowerCase();

// Many skins have no top-level icon in valorant-api: fall back to a level, then a variant, then the weapon.
export function skinIcons(skin, weapon) {
  const all = [
    isDefaultSkin(skin) ? weapon?.displayIcon : null,
    skin.displayIcon,
    ...(skin.levels ?? []).map((l) => l.displayIcon),
    ...(skin.chromas ?? []).flatMap((c) => [c.fullRender, c.displayIcon]),
    ...(skin.chromas ?? []).map((c) => c.swatch),
    weapon?.displayIcon,
  ];
  return [...new Set(all.filter(Boolean))];
}
export const skinIcon = (skin, weapon) => skinIcons(skin, weapon)[0] || "";
const isDefaultSkin = (s) => /\bstandard\b|random favorite|random/i.test(s.displayName ?? "");

// Skins owned for a weapon, with the highest owned level.
export function ownedSkins(weapon, ownedLevelIds) {
  const owned = new Set(ownedLevelIds.map(lc));
  return (weapon.skins ?? []).map((skin) => {
    const levels = skin.levels ?? [];
    const have = levels.filter((l) => owned.has(lc(l.uuid)));
    if (!have.length && !isDefaultSkin(skin)) return null;
    const level = have.at(-1) ?? levels[0];
    return level ? { skin, levelId: level.uuid } : null;
  }).filter(Boolean);
}

// Owned variants: the first (default) one always is.
export function ownedChromas(skin, ownedChromaIds) {
  const owned = new Set(ownedChromaIds.map(lc));
  return (skin.chromas ?? []).filter((c, i) => i === 0 || owned.has(lc(c.uuid)));
}

export function buildSkinEdit(weapon, skin, levelId, chromaId) {
  return { kind: "skin", weaponId: weapon.uuid, skinId: skin.uuid, skinLevelId: levelId, chromaId: chromaId ?? skin.chromas?.[0]?.uuid };
}

export function ownedBuddies(buddies, ownedCharms) {
  const byLevel = new Map();
  for (const b of buddies) for (const l of b.levels ?? []) byLevel.set(lc(l.uuid), { buddy: b, levelId: l.uuid });
  return ownedCharms.map((c) => {
    const hit = byLevel.get(lc(c.itemId));
    return hit ? { ...hit, instanceId: c.instanceId } : null;
  }).filter(Boolean);
}

export function buildCharmEdit(weapon, owned) {
  return { kind: "charm", weaponId: weapon.uuid, charmId: owned.buddy.uuid, charmLevelId: owned.levelId, charmInstanceId: owned.instanceId };
}

// Total VP price of the owned skins that have a store price (level 1 of each skin is the offer).
export function collectionValue(weapons, ownedLevelIds, prices) {
  const owned = new Set(ownedLevelIds.map(lc));
  let total = 0, priced = 0, count = 0;
  for (const w of weapons) for (const s of w.skins ?? []) {
    if (isDefaultSkin(s) || !(s.levels ?? []).some((l) => owned.has(lc(l.uuid)))) continue;
    count++;
    const p = prices?.[lc(s.levels[0]?.uuid ?? "")];
    if (p) { total += p; priced++; }
  }
  return { total, priced, count };
}

// Owned skins counted by edition (Select, Deluxe, Premium, Exclusive, Ultra).
export function countByTier(weapons, ownedLevelIds, tierNames) {
  const owned = new Set(ownedLevelIds.map(lc));
  const out = new Map();
  let total = 0;
  for (const w of weapons) for (const s of w.skins ?? []) {
    if (isDefaultSkin(s) || !(s.levels ?? []).some((l) => owned.has(lc(l.uuid)))) continue;
    const name = tierNames[lc(s.contentTierUuid ?? "")] ?? "Other";
    out.set(name, (out.get(name) ?? 0) + 1); total++;
  }
  return { total, tiers: [...out].sort((a, b) => b[1] - a[1]) };
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
// A listed URL can still 404 (broken-image X): on error, try the next candidate, then show a placeholder.
const picture = (icons) => {
  const list = [].concat(icons).filter(Boolean);
  const none = () => el("div", { className: "noicon", textContent: "No image" });
  if (!list.length) return none();
  let i = 0;
  const img = el("img", { src: list[0], alt: "", loading: "lazy" });
  img.onerror = () => { i++; if (i < list.length) img.src = list[i]; else img.replaceWith(none()); };
  return img;
};
const item = (icon, name, sub, on, selected) => {
  const pic = picture(icon);
  const c = el("div", { className: `card tap ${selected ? "sel" : ""}`, onclick: on }, pic, el("div", { className: "name", textContent: name }));
  if (sub) c.append(el("div", { className: "price", textContent: sub }));
  return c;
};

export async function renderCollection(root, data, onEquip) {
  const [weapons, buddies, tierNames] = await Promise.all([getWeapons(), getBuddies(), getContentTiers()]);
  const summary = countByTier(weapons, data.owned.levels, tierNames);
  const gunOf = (w) => data.loadout.Guns.find((g) => lc(g.ID) === lc(w.uuid));
  const st = { weapon: null, skin: null, chroma: null, busy: false, q: "", missing: false };
  let drawn = false;

  async function apply(edit) {
    if (st.busy) return;
    st.busy = true; draw();
    try { data.loadout = await onEquip(edit); st.skin = null; }
    catch { alert("Couldn't equip it (Riot refused the change)."); }
    st.busy = false; draw();
  }

  const matchesQ = (...names) => !st.q || names.some((n) => String(n ?? "").toLowerCase().includes(st.q.toLowerCase()));
  function searchBox() {
    const input = el("input", { type: "search", placeholder: "Search weapon or skin…", value: st.q, className: "search" });
    input.oninput = () => { st.q = input.value; const pos = input.selectionStart; draw(); const n = root.querySelector(".search"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    return input;
  }
  function weaponList() {
    const grid = el("div", { className: "grid two" });
    const fav = getFavWeapons();
    const ordered = weapons.filter((x) => gunOf(x)).sort((a, b) => fav.includes(b.uuid) - fav.includes(a.uuid));
    for (const w of ordered) {
      const eq = w.skins?.find((s) => lc(s.uuid) === lc(gunOf(w).SkinID));
      if (!matchesQ(w.displayName, eq?.displayName)) continue;
      const card = item(eq ? skinIcons(eq, w) : w.displayIcon, w.displayName, eq?.displayName, () => { st.weapon = w; st.q = ""; draw(); });
      const star = el("button", { className: "fav", textContent: fav.includes(w.uuid) ? "★" : "☆", ariaLabel: "Favorite weapon",
        onclick: (e) => { e.stopPropagation(); toggleFavWeapon(w.uuid); draw(); } });
      card.append(star);
      grid.append(card);
    }
    const val = data.prices ? collectionValue(weapons, data.owned.levels, data.prices) : null;
    const sum = el("div", { className: "card" }, el("div", { className: "name", textContent: `${summary.total} skins owned` }),
      ...(val?.priced ? [el("div", { className: "price", textContent: `Worth about ${val.total.toLocaleString("en-US")} VP at store prices (${val.priced} of ${val.count} skins have one; battle pass and event skins don't)` })] : []),
      el("div", { className: "price", textContent: summary.tiers.map(([n, c]) => `${n} ${c}`).join(" · ") }));
    const presets = el("div", { className: "card" }, el("div", { className: "name", textContent: "Loadout presets" }),
      el("div", { className: "price", textContent: "Save all your equipped skins and buddies, and bring them back with one tap." }));
    for (const p of getPresets()) {
      presets.append(el("div", { className: "pv-row", style: "margin-top:8px" },
        el("button", { className: "pv-chip", textContent: `Apply “${p.name}”`, onclick: () => { if (confirm(`Equip the preset “${p.name}”? Skins you no longer own are skipped by Riot.`)) apply({ kind: "preset", guns: p.guns }); } }),
        el("button", { className: "pv-chip", textContent: "Delete", onclick: () => { deletePreset(p.name); draw(); } })));
    }
    presets.append(el("div", { className: "pv-row", style: "margin-top:8px" }, el("button", { className: "pv-chip", textContent: "Save current loadout",
      onclick: () => { const name = prompt("Name this preset"); if (name?.trim()) { savePreset(name.trim(), data.loadout.Guns); draw(); } } })));
    return [sum, presets, searchBox(), grid];
  }

  function weaponDetail() {
    const w = st.weapon, gun = gunOf(w);
    const out = [el("button", { className: "back", textContent: "← Weapons", onclick: () => { st.weapon = null; st.skin = null; st.q = ""; draw(); } }),
      el("h2", { textContent: `${w.displayName} · Skins` }), searchBox()];
    const skins = ownedSkins(w, data.owned.levels);
    const grid = el("div", { className: "grid two" });
    for (const o of skins) {
      if (!matchesQ(o.skin.displayName)) continue;
      const equipped = lc(gun.SkinID) === lc(o.skin.uuid);
      grid.append(item(skinIcons(o.skin, w), o.skin.displayName, equipped ? "Equipped" : "", () => { st.skin = o; st.chroma = null; draw(); }, equipped || st.skin?.skin.uuid === o.skin.uuid));
    }
    out.push(grid);
    const ownedIds = new Set(skins.map((o) => lc(o.skin.uuid)));
    const absent = (w.skins ?? []).filter((x) => !ownedIds.has(lc(x.uuid)) && !isDefaultSkin(x) && (x.levels ?? []).length);
    if (absent.length) {
      out.push(el("div", { className: "pv-row", style: "margin:12px 0" }, el("button", { className: `pv-chip ${st.missing ? "on" : ""}`,
        textContent: st.missing ? `Hide the ${absent.length} skins you don't own` : `Show the ${absent.length} skins you don't own`, onclick: () => { st.missing = !st.missing; draw(); } })));
      if (st.missing) {
        const miss = el("div", { className: "grid two" });
        for (const x of absent) {
          if (!matchesQ(x.displayName)) continue;
          const c = item(skinIcons(x, w), x.displayName, "Not owned", () => {});
          c.classList.add("unowned"); miss.append(c);
        }
        out.push(miss);
      }
    }
    if (st.skin) {
      const chromas = ownedChromas(st.skin.skin, data.owned.chromas);
      const bar = el("div", { className: "card" }, el("div", { className: "name", textContent: st.skin.skin.displayName }));
      if (chromas.length > 1) {
        const sw = el("div", { className: "rounds" });
        for (const c of chromas) sw.append(el("img", { className: `swatch ${st.chroma === c.uuid ? "on" : ""}`, src: c.swatch ?? c.displayIcon ?? "", alt: c.displayName ?? "", onclick: () => { st.chroma = c.uuid; draw(); } }));
        bar.append(sw);
      }
      bar.append(el("button", { className: "primary", disabled: st.busy, textContent: st.busy ? "…" : "Equip",
        onclick: () => apply(buildSkinEdit(w, st.skin.skin, st.skin.levelId, st.chroma ?? undefined)) }));
      out.push(bar);
    }
    out.push(el("h2", { textContent: "Buddy" }));
    const bg = el("div", { className: "grid two" });
    if (gun.CharmID) bg.append(el("button", { className: "back", textContent: "Remove buddy", onclick: () => apply({ kind: "charmRemove", weaponId: w.uuid }) }));
    for (const o of ownedBuddies(buddies, data.owned.charms)) {
      const eq = gun.CharmInstanceID && lc(gun.CharmInstanceID) === lc(o.instanceId ?? "");
      bg.append(item(o.buddy.displayIcon, o.buddy.displayName, eq ? "Equipped" : "", () => apply(buildCharmEdit(w, o)), eq));
    }
    out.push(bg);
    return out;
  }

  function draw() {
    root.classList.toggle("still", drawn); drawn = true;
    root.replaceChildren(...(st.weapon ? weaponDetail() : weaponList()));
  }
  draw();
}
