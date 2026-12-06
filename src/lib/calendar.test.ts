import { describe, expect, it } from "vitest";
import { buildDays, localToInstant, monthGridStart, startOfWeek, SLOT_MS } from "./calendar";

const TZ = "Europe/Zurich";

describe("week helpers", () => {
  it("weeks start on Monday", () => {
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30"); // Sunday → previous Monday
    expect(startOfWeek("2026-11-30")).toBe("2026-11-30");
  });
  it("month grid starts on the Monday before the 1st", () => {
    expect(monthGridStart("2026-12-17")).toBe("2026-11-30");
  });
});

describe("buildDays", () => {
  it("creates 48 half-hour slots for a regular day", () => {
    const { days, instants } = buildDays("2026-12-07", 1, TZ);
    expect(days[0].slots).toHaveLength(48);
    expect(instants).toHaveLength(48);
    expect(days[0].slots[0]).toEqual({ localMin: 0, instants: [Date.UTC(2026, 11, 6, 23, 0)] });
    expect(days[0].dayOfWeek).toBe(1);
  });

  it("drops the non-existent hour on spring-forward day (46 slots)", () => {
    const { days, instants } = buildDays("2026-03-29", 1, TZ);
    const mins = days[0].slots.map((s) => s.localMin);
    expect(instants).toHaveLength(46);
    expect(mins).not.toContain(120); // 02:00 does not exist
    expect(mins).not.toContain(150);
    expect(mins).toContain(180);
  });

  it("merges the repeated hour on fall-back day (50 instants, 48 rows)", () => {
    const { days, instants } = buildDays("2026-10-25", 1, TZ);
    expect(instants).toHaveLength(50);
    expect(days[0].slots).toHaveLength(48);
    const twoAm = days[0].slots.find((s) => s.localMin === 120)!;
    expect(twoAm.instants).toHaveLength(2);
    expect(twoAm.instants[1] - twoAm.instants[0]).toBe(60 * 60_000);
  });

  it("produces contiguous instants across days", () => {
    const { instants } = buildDays("2026-12-07", 7, TZ);
    for (let i = 1; i < instants.length; i++) expect(instants[i] - instants[i - 1]).toBe(SLOT_MS);
  });
});

describe("localToInstant", () => {
  it("handles midnight at the end of the day", () => {
    expect(localToInstant("2026-12-07", 1440, TZ)).toBe(Date.UTC(2026, 11, 7, 23, 0));
  });
});
