import { describe, it, expect } from "vitest";
import { ownedSkins, ownedChromas, buildSkinEdit, ownedBuddies, buildCharmEdit } from "../collection-view.js";

const weapon = { uuid: "W1", skins: [
  { uuid: "S-std", displayName: "Vandal standard", levels: [{ uuid: "L-std" }], chromas: [{ uuid: "C-std" }] },
  { uuid: "S-a", displayName: "Reaver", levels: [{ uuid: "LA1" }, { uuid: "LA2" }, { uuid: "LA3" }], chromas: [{ uuid: "CA0" }, { uuid: "CA1" }, { uuid: "CA2" }] },
  { uuid: "S-b", displayName: "Prime", levels: [{ uuid: "LB1" }], chromas: [{ uuid: "CB0" }] },
] };

describe("collection view logic", () => {
  it("ownedSkins keeps owned skins at their highest owned level and always the standard one", () => {
    const r = ownedSkins(weapon, ["la1", "LA2"]);
    expect(r.map((o) => o.skin.uuid)).toEqual(["S-std", "S-a"]);
    expect(r.find((o) => o.skin.uuid === "S-a").levelId).toBe("LA2");
  });
  it("ownedChromas always includes the default, plus owned variants only", () => {
    expect(ownedChromas(weapon.skins[1], ["ca2"]).map((c) => c.uuid)).toEqual(["CA0", "CA2"]);
  });
  it("buildSkinEdit defaults to the first chroma", () => {
    expect(buildSkinEdit(weapon, weapon.skins[1], "LA2")).toEqual({ kind: "skin", weaponId: "W1", skinId: "S-a", skinLevelId: "LA2", chromaId: "CA0" });
    expect(buildSkinEdit(weapon, weapon.skins[1], "LA2", "CA1").chromaId).toBe("CA1");
  });
  it("ownedBuddies maps charm level ids to buddies and keeps instance ids; unknown ones are dropped", () => {
    const buddies = [{ uuid: "B1", displayName: "Duck", levels: [{ uuid: "BL1" }] }];
    const r = ownedBuddies(buddies, [{ itemId: "bl1", instanceId: "i1" }, { itemId: "nope", instanceId: "i2" }]);
    expect(r).toHaveLength(1);
    expect(buildCharmEdit(weapon, r[0])).toEqual({ kind: "charm", weaponId: "W1", charmId: "B1", charmLevelId: "BL1", charmInstanceId: "i1" });
  });
});

import { skinIcon } from "../collection-view.js";
describe("skinIcon", () => {
  it("falls back from skin to level to variant to weapon", () => {
    const w = { displayIcon: "weapon.png" };
    expect(skinIcon({ displayIcon: "skin.png" }, w)).toBe("skin.png");
    expect(skinIcon({ displayIcon: null, levels: [{ displayIcon: null }, { displayIcon: "lvl.png" }] }, w)).toBe("lvl.png");
    expect(skinIcon({ levels: [{}], chromas: [{ fullRender: "full.png" }] }, w)).toBe("full.png");
    expect(skinIcon({ chromas: [{ displayIcon: "chroma.png" }] }, w)).toBe("chroma.png");
    expect(skinIcon({}, w)).toBe("weapon.png");
    expect(skinIcon({}, undefined)).toBe("");
  });
});

import { skinIcons } from "../collection-view.js";
describe("skinIcons", () => {
  it("lists every distinct candidate, weapon last", () => {
    expect(skinIcons({ displayIcon: "a.png", levels: [{ displayIcon: "a.png" }, { displayIcon: "b.png" }], chromas: [{ fullRender: "c.png" }] }, { displayIcon: "w.png" }))
      .toEqual(["a.png", "b.png", "c.png", "w.png"]);
  });
});

import { countByTier } from "../collection-view.js";
it("counts owned skins per edition and ignores standard ones", () => {
  const weapons = [{ skins: [
    { displayName: "Standard Classic", contentTierUuid: "t1", levels: [{ uuid: "L0" }] },
    { displayName: "Prime", contentTierUuid: "T1", levels: [{ uuid: "L1" }] },
    { displayName: "Reaver", contentTierUuid: "t2", levels: [{ uuid: "l2" }] },
    { displayName: "Not owned", contentTierUuid: "t2", levels: [{ uuid: "L3" }] },
  ] }];
  expect(countByTier(weapons, ["l0", "L1", "L2"], { t1: "Select", t2: "Premium" })).toEqual({ total: 2, tiers: [["Select", 1], ["Premium", 1]] });
});

import { collectionValue } from "../collection-view.js";
it("collectionValue adds the store price of owned skins and skips standard ones", () => {
  const weapons = [{ skins: [
    { displayName: "Standard Classic", levels: [{ uuid: "L0" }] },
    { displayName: "Prime", levels: [{ uuid: "L1" }, { uuid: "L1b" }] },
    { displayName: "Battle pass skin", levels: [{ uuid: "L2" }] },
    { displayName: "Not owned", levels: [{ uuid: "L3" }] },
  ] }];
  expect(collectionValue(weapons, ["l0", "L1b", "L2"], { l1: 1775, l3: 999 })).toEqual({ total: 1775, priced: 1, count: 2 });
});
