import { getWeapons, getBuddies } from "./assets.js";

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
  const [weapons, buddies] = await Promise.all([getWeapons(), getBuddies()]);
  const gunOf = (w) => data.loadout.Guns.find((g) => lc(g.ID) === lc(w.uuid));
  const st = { weapon: null, skin: null, chroma: null, busy: false };
  let drawn = false;

  async function apply(edit) {
    if (st.busy) return;
    st.busy = true; draw();
    try { data.loadout = await onEquip(edit); st.skin = null; }
    catch { alert("Couldn't equip it (Riot refused the change)."); }
    st.busy = false; draw();
  }

  function weaponList() {
    const grid = el("div", { className: "grid two" });
    for (const w of weapons.filter((x) => gunOf(x))) {
      const eq = w.skins?.find((s) => lc(s.uuid) === lc(gunOf(w).SkinID));
      grid.append(item(eq ? skinIcons(eq, w) : w.displayIcon, w.displayName, eq?.displayName, () => { st.weapon = w; draw(); }));
    }
    return [grid];
  }

  function weaponDetail() {
    const w = st.weapon, gun = gunOf(w);
    const out = [el("button", { className: "back", textContent: "← Weapons", onclick: () => { st.weapon = null; st.skin = null; draw(); } }),
      el("h2", { textContent: `${w.displayName} · Skins` })];
    const skins = ownedSkins(w, data.owned.levels);
    const grid = el("div", { className: "grid two" });
    for (const o of skins) {
      const equipped = lc(gun.SkinID) === lc(o.skin.uuid);
      grid.append(item(skinIcons(o.skin, w), o.skin.displayName, equipped ? "Equipped" : "", () => { st.skin = o; st.chroma = null; draw(); }, equipped || st.skin?.skin.uuid === o.skin.uuid));
    }
    out.push(grid);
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
