import { it, expect } from "vitest";
import { buildPayload } from "../lib/payload.mjs";

it("buildPayload includes cookies/region/shard and never a password field", () => {
  const p = buildPayload({ cookies: { ssid: "s" } }, "eu", "eu");
  expect(p).toEqual({ cookies: { ssid: "s" }, region: "eu", shard: "eu" });
  expect(JSON.stringify(p).toLowerCase()).not.toContain("password");
});

it("buildPayload adds the label only when given", () => {
  expect(buildPayload({ cookies: { ssid: "s" } }, "eu", "eu", "Smurf").label).toBe("Smurf");
  expect("label" in buildPayload({ cookies: { ssid: "s" } }, "eu", "eu")).toBe(false);
});
