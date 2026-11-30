import { it, expect } from "vitest";
import { formatCountdown } from "../shop-view.js";

it("formats days", () => expect(formatCountdown(93784)).toBe("1d 02h 03m"));
it("formats hours", () => expect(formatCountdown(7384)).toBe("02h 03m 04s"));
it("zero", () => expect(formatCountdown(0)).toBe("00:00"));
it("negative", () => expect(formatCountdown(-5)).toBe("00:00"));
