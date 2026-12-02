import { pd, pdSend } from "./riot.js";

const TYPE = {
  level: "e7c63390-eda7-46e0-bb7a-a6abdacd2433",
  chroma: "3ad1b2b2-acdb-4524-852f-954a76ddae0a",
  charm: "dd3bf334-87f3-40bd-b043-682a57a8dc3a",
};
const LOADOUTS = ["/personalization/v2/players/{puuid}/playerloadout", "/personalization/v3/players/{puuid}/playerloadout"];

const trim = (l) => ({ Guns: l.Guns ?? [], Sprays: l.Sprays ?? [], Identity: l.Identity ?? {}, Incognito: !!l.Incognito });

// edit : {kind:"skin", weaponId, skinId, skinLevelId, chromaId} | {kind:"charm", weaponId, charmId, charmLevelId, charmInstanceId} | {kind:"charmRemove", weaponId}
export function applyEdit(loadout, edit) {
  const guns = (loadout.Guns ?? []).map((g) => ({ ...g }));
  if (edit.kind === "preset") {
    // A saved set of guns: only the skin and charm fields are applied, to the weapons that exist.
    for (const p of edit.guns ?? []) {
      const g = guns.find((x) => String(x.ID).toLowerCase() === String(p.ID).toLowerCase());
      if (!g || typeof p.SkinID !== "string" || typeof p.SkinLevelID !== "string" || typeof p.ChromaID !== "string") continue;
      g.SkinID = p.SkinID; g.SkinLevelID = p.SkinLevelID; g.ChromaID = p.ChromaID;
      if (p.CharmInstanceID && p.CharmID && p.CharmLevelID) { g.CharmInstanceID = p.CharmInstanceID; g.CharmID = p.CharmID; g.CharmLevelID = p.CharmLevelID; }
      else { delete g.CharmInstanceID; delete g.CharmID; delete g.CharmLevelID; }
    }
    return { ...loadout, Guns: guns };
  }
  const gun = guns.find((g) => String(g.ID).toLowerCase() === String(edit.weaponId).toLowerCase());
  if (!gun) throw Object.assign(new Error("unknown_weapon"), { status: 400 });
  if (edit.kind === "skin") {
    gun.SkinID = edit.skinId; gun.SkinLevelID = edit.skinLevelId; gun.ChromaID = edit.chromaId;
  } else if (edit.kind === "charm") {
    gun.CharmInstanceID = edit.charmInstanceId; gun.CharmID = edit.charmId; gun.CharmLevelID = edit.charmLevelId;
  } else if (edit.kind === "charmRemove") {
    delete gun.CharmInstanceID; delete gun.CharmID; delete gun.CharmLevelID;
  } else throw Object.assign(new Error("bad_edit"), { status: 400 });
  return { ...loadout, Guns: guns };
}

export function normalizeOwned(levels, chromas, charms) {
  return {
    levels: (levels.Entitlements ?? []).map((e) => e.ItemID),
    chromas: (chromas.Entitlements ?? []).map((e) => e.ItemID),
    charms: (charms.Entitlements ?? []).map((e) => ({ itemId: e.ItemID, instanceId: e.InstanceID ?? null })),
  };
}

// Riot has versioned this endpoint; try v2 then v3 and remember which one answered.
async function readLoadout(env, accountId) {
  let last;
  for (const path of LOADOUTS) {
    try { return { path, loadout: await pd(env, accountId, path) }; }
    catch (e) { if (![400, 404, 410].includes(e.status)) throw e; last = e; }
  }
  throw last;
}

export async function getCollection(env, accountId) {
  const [lv, ch, cm, { loadout }] = await Promise.all([
    pd(env, accountId, `/store/v1/entitlements/{puuid}/${TYPE.level}`),
    pd(env, accountId, `/store/v1/entitlements/{puuid}/${TYPE.chroma}`),
    pd(env, accountId, `/store/v1/entitlements/{puuid}/${TYPE.charm}`),
    readLoadout(env, accountId),
  ]);
  return { owned: normalizeOwned(lv, ch, cm), loadout: trim(loadout) };
}

export async function equip(env, accountId, edit) {
  const { path, loadout: current } = await readLoadout(env, accountId);
  const next = trim(applyEdit(current, edit));
  await pdSend(env, accountId, "PUT", path, next);
  return { loadout: next };
}
