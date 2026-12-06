import { describe, expect, it } from "vitest";
import { countStates, normalizeHeatmapConfig, scoreSlot, type HeatmapConfig, type SlotCounts } from "./heatmap";

const c = (yes: number, maybe = 0, no = 0, unset = 0): SlotCounts => ({ yes, maybe, no, unset });
const ALL: HeatmapConfig = { minPlayers: null, maxMissingForGood: 0 };
const level = (counts: SlotCounts, cfg: HeatmapConfig = ALL) => scoreSlot(counts, cfg).level;

describe("scoreSlot – everyone required (default)", () => {
  it("optimal when everyone says YES", () => expect(level(c(4))).toBe("optimal"));
  it("good when everyone can make it with at least one MAYBE", () => expect(level(c(3, 1))).toBe("good"));
  it("good when all MAYBE", () => expect(level(c(0, 4))).toBe("good"));
  it("uncertain when still possible but answers are pending", () => {
    expect(level(c(2, 1, 0, 1))).toBe("uncertain");
  });
  it("unavailable as soon as someone says NO", () => expect(level(c(3, 0, 1))).toBe("unavailable"));
  it("unavailable when NO and UNSET mix", () => expect(level(c(2, 0, 1, 1))).toBe("unavailable"));
  it("empty when nobody answered or no members", () => {
    expect(level(c(0, 0, 0, 4))).toBe("empty");
    expect(level(c(0))).toBe("empty");
  });
});

describe("scoreSlot – minPlayers threshold", () => {
  const cfg: HeatmapConfig = { minPlayers: 3, maxMissingForGood: 0 };
  it("optimal with enough YES even if others say NO", () => expect(level(c(3, 0, 2), cfg)).toBe("optimal"));
  it("good with enough YES+MAYBE", () => expect(level(c(2, 1, 2), cfg)).toBe("good"));
  it("uncertain when pending answers could still reach the threshold", () => {
    expect(level(c(1, 1, 1, 2), cfg)).toBe("uncertain");
  });
  it("unavailable when the threshold can no longer be reached", () => {
    expect(level(c(1, 0, 3, 1), cfg)).toBe("unavailable");
  });
  it("minPlayers larger than the group is capped to the group size", () => {
    expect(level(c(2), { minPlayers: 10, maxMissingForGood: 0 })).toBe("optimal");
  });
});

describe("scoreSlot – almost everyone (maxMissingForGood)", () => {
  const cfg: HeatmapConfig = { minPlayers: null, maxMissingForGood: 1 };
  it("good when exactly one member is missing", () => {
    expect(level(c(4, 0, 1), cfg)).toBe("good");
    expect(level(c(3, 1, 0, 1), cfg)).toBe("good");
  });
  it("unavailable when two are missing", () => expect(level(c(3, 0, 2), cfg)).toBe("unavailable"));
  it("still optimal when everyone says YES", () => expect(level(c(5), cfg)).toBe("optimal"));
  it("respects minPlayers in almost-everyone mode", () => {
    expect(level(c(1, 0, 1), { minPlayers: 2, maxMissingForGood: 1 })).toBe("unavailable");
  });
});

describe("intensity & helpers", () => {
  it("weights MAYBE as half", () => {
    expect(scoreSlot(c(2, 2), ALL).intensity).toBeCloseTo(0.75);
  });
  it("counts state codes", () => expect(countStates("YYMN--")).toEqual(c(2, 1, 1, 2)));
  it("normalizes config", () => {
    expect(normalizeHeatmapConfig(null)).toEqual(ALL);
    expect(normalizeHeatmapConfig({ minPlayers: 0, maxMissingForGood: -3 })).toEqual({
      minPlayers: 1,
      maxMissingForGood: 0,
    });
  });
});
