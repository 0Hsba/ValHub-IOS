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
