import { describe, it, expect } from "vitest";
import { pickSeasonPass, levelInfo, missionProgress } from "../pass-view.js";

const def = (uuid, relationUuid, relationType = "Season") => ({ uuid, displayName: uuid, content: { relationType, relationUuid, chapters: [{ levels: [{ xp: 1000 }, { xp: 2000 }, { xp: 3000 }] }] } });
const now = Date.parse("2026-12-01T00:00:00Z");
const seasons = [
  { uuid: "act-old", startTime: "2026-01-01T00:00:00Z", endTime: "2026-06-01T00:00:00Z" },
  { uuid: "act-now", startTime: "2026-10-01T00:00:00Z", endTime: "2027-01-01T00:00:00Z" },
];

describe("pass", () => {
  it("picks the pass of the running act that the player owns", () => {
    const defs = [def("p-old", "act-old"), def("p-now", "act-now"), def("p-event", "act-now", "Event")];
    expect(pickSeasonPass(defs, seasons, ["p-old", "p-now", "p-event"], now).uuid).toBe("p-now");
  });
  it("returns null when none matches", () => {
    expect(pickSeasonPass([def("p-old", "act-old")], seasons, ["p-old"], now)).toBeNull();
  });
  it("levelInfo gives next-level xp, ratio and maxLevel", () => {
    expect(levelInfo(def("p", "a"), 1, 500)).toMatchObject({ maxLevel: 3, nextXp: 2000, ratio: 0.25, done: false });
    expect(levelInfo(def("p", "a"), 3, 0)).toMatchObject({ done: true, ratio: 1 });
  });
  it("missionProgress sums capped objective progress", () => {
    const d = { objectives: [{ objectiveUuid: "A", value: 5 }, { objectiveUuid: "B", value: 2 }] };
    const m = { complete: false, objectives: [{ id: "a", progress: 9 }, { id: "b", progress: 1 }] };
    expect(missionProgress(d, m)).toEqual({ done: 6, total: 7 });
    expect(missionProgress(d, { ...m, complete: true })).toEqual({ done: 7, total: 7 });
  });
});

import { passTiers } from "../pass-view.js";
describe("passTiers", () => {
  const d = { content: { chapters: [
    { levels: [{ xp: 1, reward: { type: "Spray", uuid: "s1" } }, { xp: 2, reward: { type: "Title", uuid: "t1" } }], freeRewards: [{ type: "Currency", uuid: "c1", amount: 5 }] },
    { levels: [{ xp: 3, reward: { type: "PlayerCard", uuid: "p1" } }], freeRewards: [{ type: "Spray", uuid: "s2" }] },
  ] } };
  it("numbers tiers across chapters and marks unlocked / next / locked", () => {
    const r = passTiers(d, 1);
    expect(r.tiers.map((t) => [t.level, t.chapter, t.state])).toEqual([[1, 1, "unlocked"], [2, 1, "next"], [3, 2, "locked"]]);
    expect(r.counts).toEqual({ total: 3, unlocked: 1, remaining: 2 });
  });
  it("free rewards unlock once their chapter is finished", () => {
    expect(passTiers(d, 2).free.map((f) => f.state)).toEqual(["unlocked", "locked"]);
    expect(passTiers(d, 3).free.map((f) => f.state)).toEqual(["unlocked", "unlocked"]);
  });
  it("handles a pass with no chapters", () => {
    expect(passTiers({ content: {} }, 0).counts).toEqual({ total: 0, unlocked: 0, remaining: 0 });
  });
});
