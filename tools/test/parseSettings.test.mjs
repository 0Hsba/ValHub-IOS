import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseSettings } from "../lib/parseSettings.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

describe("parseSettings", () => {
  it("returns ssid and other cookies from fixture", () => {
    const { cookies } = parseSettings(fx("settings.yaml"));
    expect(cookies.ssid).toBe("FAKE_SSID");
    expect(cookies.clid).toBe("FAKE_CLID");
  });
  it("throws no_ssid when missing", () => {
    expect(() => parseSettings(fx("nossid.yaml"))).toThrow("no_ssid");
  });
});
