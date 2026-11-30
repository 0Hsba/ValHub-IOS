import { it, expect } from "vitest";
import { agentsToShow } from "../agent-view.js";

const agents = [{ uuid: "A1", name: "Jett" }, { uuid: "A2", name: "Sage" }, { uuid: "A3", name: "Omen" }];
it("shows only unlocked agents (case-insensitive)", () => {
  expect(agentsToShow(agents, ["a1", "A3"]).map((a) => a.name)).toEqual(["Jett", "Omen"]);
});
it("shows nobody when the unlocked list is empty (no fallback to all agents)", () => {
  expect(agentsToShow(agents, [])).toEqual([]);
});
it("ignores unlocked ids that are unknown to the asset list", () => {
  expect(agentsToShow(agents, ["a2", "zzz"]).map((a) => a.name)).toEqual(["Sage"]);
});

import { lockState } from "../agent-view.js";
it("lock opens only when every teammate has picked an agent", () => {
  expect(lockState({ players: [{ agentId: "a" }, { agentId: null }] })).toEqual({ ready: false, picked: 1, total: 2 });
  expect(lockState({ players: [{ agentId: "a" }, { agentId: "b" }] }).ready).toBe(true);
  expect(lockState({ players: [] }).ready).toBe(false);
});

import { formatForm } from "../agent-view.js";
it("formats recent form and tolerates no data", () => {
  expect(formatForm({ kd: 1.2, kda: 1.8, hs: 24, games: 5 })).toBe("K/D 1.2 · KDA 1.8 · HS 24% · last 5");
  expect(formatForm(null)).toBe("");
});
