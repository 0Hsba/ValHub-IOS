import { it, expect } from "vitest";
import { formatDelta } from "../rank-view.js";
import { formatDuration, kdaRatio } from "../matches-view.js";

it("formatDelta signs", () => {
  expect(formatDelta(18)).toBe("+18");
  expect(formatDelta(-18)).toBe("-18");
  expect(formatDelta(0)).toBe("±0");
});
it("formatDuration rounds to minutes", () => expect(formatDuration(1800000)).toBe("30 min"));
it("kdaRatio handles zero deaths", () => {
  expect(kdaRatio(20, 10, 5)).toBe("2.50");
  expect(kdaRatio(3, 0, 1)).toBe("4.00");
});

import { roundReason, queueName } from "../matches-view.js";
import { kindOfReward, kindOfItemType } from "../assets.js";
it("roundReason maps Riot round results to a symbol", () => {
  expect(roundReason("Elimination")[0]).toBe("E");
  expect(roundReason("Bomb detonated")[0]).toBe("B");
  expect(roundReason("Bomb defused")[0]).toBe("D");
  expect(roundReason("Weird")).toEqual(["", "Weird"]);
});
it("queueName prettifies known queues", () => {
  expect(queueName("competitive")).toBe("Competitive");
  expect(queueName("spikerush")).toBe("Spike Rush");
  expect(queueName(undefined)).toBe("Match");
});
it("maps reward types and store item types to a kind", () => {
  expect(kindOfReward("EquippableCharmLevel")).toBe("charm");
  expect(kindOfReward("Nope")).toBeNull();
  expect(kindOfItemType("DD3BF334-87F3-40BD-B043-682A57A8DC3A")).toBe("charm");
  expect(kindOfItemType("3f296c07-64c3-494c-923b-fe692a4fa1bd")).toBe("card");
});

import { rrSeries } from "../rank-view.js";
it("rrSeries accumulates net RR from oldest to newest", () => {
  expect(rrSeries([{ rrEarned: -10 }, { rrEarned: 20 }, { rrEarned: 15 }])).toEqual([15, 35, 25]);
});

import { rrToday, rankInDanger } from "../today-view.js";
import { winsToday, gamesToday } from "../prefs.js";
it("today helpers count only today's games and RR", () => {
  const now = new Date("2026-12-02T20:00:00").getTime();
  const at = (iso) => new Date(iso).getTime();
  expect(rrToday([{ startTime: at("2026-12-02T10:00:00"), rrEarned: 20 }, { startTime: at("2026-12-02T12:00:00"), rrEarned: -10 }, { startTime: at("2026-12-01T12:00:00"), rrEarned: 99 }], now)).toBe(10);
  const ms = [{ won: true, startedAt: at("2026-12-02T09:00:00") }, { won: false, startedAt: at("2026-12-02T10:00:00") }, { won: true, startedAt: at("2026-12-01T10:00:00") }];
  expect(winsToday(ms, now)).toBe(1);
  expect(gamesToday(ms, now)).toBe(2);
});
it("rank in danger needs 3 RR losses in a row and low RR", () => {
  const lose = { rrEarned: -15 };
  expect(rankInDanger({ tier: 14, rr: 10, updates: [lose, lose, lose] })).toBe(true);
  expect(rankInDanger({ tier: 14, rr: 60, updates: [lose, lose, lose] })).toBe(false);
  expect(rankInDanger({ tier: 14, rr: 10, updates: [lose, { rrEarned: 12 }, lose] })).toBe(false);
});

import { coachTips, filterMatches } from "../matches-view.js";
import { acsTrend } from "../rank-view.js";
import { historyToCsv } from "../export.js";
it("coach only states what the numbers show", () => {
  const me = { isMe: true, teamId: "B", hs: 12, firstKills: 0, firstDeaths: 4, kills: 5, deaths: 15, adr: 60 };
  const mate = { teamId: "B", adr: 120 };
  const tips = coachTips({ players: [me, mate] });
  expect(tips.length).toBe(4);
  expect(tips[0]).toContain("12%");
  expect(coachTips({ players: [{ isMe: true, teamId: "B", hs: 22, firstKills: 1, firstDeaths: 1, kills: 15, deaths: 14, adr: 130 }] })).toEqual(["An even game: no big gap stands out in these numbers."]);
});
it("filters matches by result and map", () => {
  const ms = [{ won: true, mapId: "a" }, { won: false, mapId: "a" }, { won: true, mapId: "b" }];
  expect(filterMatches(ms, { result: "win", map: "all" }).length).toBe(2);
  expect(filterMatches(ms, { result: "loss", map: "a" }).length).toBe(1);
  expect(filterMatches(ms, { result: "all", map: "all" }).length).toBe(3);
});
it("acsTrend compares the older and the newer half", () => {
  expect(acsTrend([{ acs: 100 }, { acs: 100 }, { acs: 200 }, { acs: 200 }])).toEqual({ first: 100, last: 200 });
  expect(acsTrend([{ acs: 1 }])).toBeNull();
});
it("historyToCsv escapes and orders columns", () => {
  const csv = historyToCsv([{ id: "m,1", at: 0, map: "x", agent: "y", won: true, k: 1, d: 2, a: 3, pts: 4, r: 5, dmg: 6, hd: 7, bd: 8, lg: 9, fk: 0 }]);
  expect(csv.split("\n")[0]).toBe("id,at,map,agent,won,k,d,a,pts,r,dmg,hd,bd,lg,fk");
  expect(csv.split("\n")[1].startsWith('"m,1",1970-01-01T00:00:00.000Z')).toBe(true);
});

import { weekRecap, toTarget } from "../today-view.js";
import { duelLines } from "../matches-view.js";
import { historyToCsv as _csv } from "../export.js";
it("weekRecap sums the last 7 days only", () => {
  const now = new Date("2026-12-02T12:00:00").getTime(), day = 86400000;
  const rank = { trend: [{ at: now - 10 * day, won: true, acs: 300, kd: 2 }, { at: now - day, won: true, acs: 200, kd: 1 }, { at: now - 2 * day, won: false, acs: 100, kd: 0.5 }],
    updates: [{ startTime: now - day, rrEarned: 20 }, { startTime: now - 3 * day, rrEarned: -10 }, { startTime: now - 20 * day, rrEarned: 99 }] };
  expect(weekRecap(rank, now)).toEqual({ games: 2, wins: 1, winRate: 50, acs: 150, kd: 0.75, rr: 10 });
  expect(weekRecap({ trend: [], updates: [] }, now)).toBeNull();
});
it("toTarget computes RR left and wins needed", () => {
  const rank = { tier: 14, rr: 40, updates: [{ rrEarned: 20 }, { rrEarned: -15 }, { rrEarned: 30 }] };
  expect(toTarget(rank, 15)).toEqual({ need: 60, wins: 3, perWin: 25 });
  expect(toTarget(rank, 14)).toBeNull();
  expect(toTarget(rank, 0)).toBeNull();
});
it("duelLines sorts by who killed you most and drops unknown players", () => {
  const d = { players: [{ puuid: "a" }, { puuid: "b" }], duels: [{ puuid: "a", kills: 3, deaths: 1 }, { puuid: "b", kills: 0, deaths: 4 }, { puuid: "zz", kills: 9, deaths: 9 }] };
  expect(duelLines(d).map((x) => x.puuid)).toEqual(["b", "a"]);
});

import { exportSettings, importSettings } from "../prefs.js";
import { seasonLabel } from "../rank-view.js";
import { weaponLines } from "../matches-view.js";
it("seasonLabel joins episode and act, with a fallback", () => {
  const seasons = [{ uuid: "E1", displayName: "EPISODE 9" }, { uuid: "A1", displayName: "ACT 2", parentUuid: "e1" }];
  expect(seasonLabel("a1", seasons)).toBe("EPISODE 9 · ACT 2");
  expect(seasonLabel("zzzz-1", seasons)).toBe("Season zzzz");
});
it("weaponLines names guns and leaves labels alone", () => {
  const out = weaponLines([{ weapon: "AAAA", count: 2 }, { weapon: "Melee", count: 1 }], [{ uuid: "aaaa", displayName: "Vandal" }]);
  expect(out).toEqual([{ name: "Vandal", count: 2 }, { name: "Melee", count: 1 }]);
});
it("importSettings rejects files that are not a ValHub backup", () => {
  expect(importSettings("nope")).toBe(0);
  expect(importSettings(JSON.stringify({ app: "other", data: {} }))).toBe(0);
});

import { savePreset, getPresets, deletePreset } from "../prefs.js";
it("presets keep only valid guns, replace by name and can be deleted", () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  savePreset("Prime", [{ ID: "a", SkinID: "s", SkinLevelID: "l", ChromaID: "c", CharmID: "x" }, { ID: "b" }]);
  savePreset("Prime", [{ ID: "a", SkinID: "s2", SkinLevelID: "l", ChromaID: "c" }]);
  expect(getPresets()).toEqual([{ name: "Prime", guns: [{ ID: "a", SkinID: "s2", SkinLevelID: "l", ChromaID: "c" }] }]);
  deletePreset("Prime");
  expect(getPresets()).toEqual([]);
});

import { sessionPatterns } from "../rank-view.js";
import { gamesWith } from "../agent-view.js";
it("sessionPatterns groups by time of day and by game number in the day", () => {
  const at = (h, d = 1) => new Date(2026, 11, d, h, 0, 0).getTime();
  const trend = [{ at: at(9), won: true }, { at: at(10), won: true }, { at: at(11), won: false }, { at: at(20), won: false }];
  const p = sessionPatterns(trend);
  expect(p.blocks).toEqual([{ label: "Morning (6–12)", games: 3, winRate: 67 }, { label: "Evening (18–24)", games: 1, winRate: 0 }]);
  expect(p.early).toEqual({ games: 2, winRate: 100 });
  expect(p.late).toEqual({ games: 2, winRate: 0 });
});
it("gamesWith ignores id case", () => {
  expect(gamesWith({ ABC: 4 }, "abc")).toBe(4);
  expect(gamesWith(null, "abc")).toBe(0);
});

import { addPurchase, getPurchases, removePurchase, totalSpent } from "../prefs.js";
it("spending log adds, totals and removes purchases and rejects bad amounts", () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  expect(addPurchase("abc", "x")).toBe(false);
  expect(addPurchase(0, "x")).toBe(false);
  expect(addPurchase("1775", "Prime Vandal", "2026-12-01")).toBe(true);
  expect(addPurchase(875)).toBe(true);
  expect(totalSpent()).toBe(2650);
  removePurchase(0);
  expect(getPurchases().map((p) => p.vp)).toEqual([875]);
});

it("importSettings drops malformed or hostile values and keeps valid ones", () => {
  const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
  const n = importSettings(JSON.stringify({ app: "valhub", data: {
    theme: "mint", goal: 3, streamer: true,
    wishlist: [{ id: "a", name: "A", icon: "javascript:alert(1)" }],
    purchases: [{ day: "2026-01-01", vp: "x" }],
    presets: "nope", notes: { m: "ok" }, hiddenCards: ["rank"],
  } }));
  expect(n).toBe(5);
  expect(store.theme).toBe('"mint"');
  expect(store.wishlist).toBeUndefined();
  expect(store.purchases).toBeUndefined();
  expect(store.presets).toBeUndefined();
});
