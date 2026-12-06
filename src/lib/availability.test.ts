import { describe, expect, it } from "vitest";
import { resolveAvailability, weekdayBit, weekIndex, type AvailabilityState, type RuleInput } from "./availability";
import { buildDays, localToInstant } from "./calendar";

const TZ = "Europe/Zurich";
const FRI = weekdayBit(5);
const MON_THU = weekdayBit(1) | weekdayBit(2) | weekdayBit(3) | weekdayBit(4);

const rule = (r: Partial<RuleInput>): RuleInput => ({
  id: Math.random().toString(36),
  timezone: TZ,
  weekdays: FRI,
  startMin: 18 * 60,
  endMin: 23 * 60 + 30,
  state: "YES",
  validFrom: null,
  validUntil: null,
  paused: false,
  position: 0,
  ...r,
});

/** Resolve one local day and return a map localMin → state (first instant). */
function resolveDay(date: string, rules: RuleInput[], overrides = new Map<number, AvailabilityState>()) {
  const { days, instants } = buildDays(date, 1, TZ);
  const res = resolveAvailability(instants, rules, overrides);
  const at = (localMin: number) => {
    const slot = days[0].slots.find((s) => s.localMin === localMin);
    if (!slot) return undefined;
    const idx = instants.indexOf(slot.instants[0]);
    return { state: res.states[idx], source: res.sources[idx] };
  };
  return { at, res, instants, days };
}

describe("resolveAvailability", () => {
  const friday = "2026-12-11";

  it("applies a weekly rule only inside its time range and weekday", () => {
    const { at } = resolveDay(friday, [rule({})]);
    expect(at(17 * 60 + 30)).toEqual({ state: "UNSET", source: "none" });
    expect(at(18 * 60)).toEqual({ state: "YES", source: "rule" });
    expect(at(23 * 60)).toEqual({ state: "YES", source: "rule" });
    expect(at(23 * 60 + 30)).toEqual({ state: "UNSET", source: "none" }); // end is exclusive
    expect(resolveDay("2026-12-10", [rule({})]).at(19 * 60)?.state).toBe("UNSET"); // Thursday
  });

  it("supports multiple rules for different weekdays", () => {
    const rules = [rule({ weekdays: MON_THU, startMin: 8 * 60, endMin: 17 * 60 + 30, state: "NO" })];
    expect(resolveDay("2026-12-07", rules).at(9 * 60)?.state).toBe("NO");
    expect(resolveDay(friday, rules).at(9 * 60)?.state).toBe("UNSET");
  });

  it("overrides beat rules, including explicit UNSET", () => {
    const t1 = localToInstant(friday, 19 * 60, TZ);
    const t2 = localToInstant(friday, 20 * 60, TZ);
    const t3 = localToInstant(friday, 21 * 60, TZ);
    const overrides = new Map<number, AvailabilityState>([
      [t1, "NO"],
      [t2, "UNSET"],
      [t3, "MAYBE"],
    ]);
    const { at } = resolveDay(friday, [rule({})], overrides);
    expect(at(19 * 60)).toEqual({ state: "NO", source: "override" });
    expect(at(20 * 60)).toEqual({ state: "UNSET", source: "override" });
    expect(at(21 * 60)).toEqual({ state: "MAYBE", source: "override" });
    expect(at(22 * 60)).toEqual({ state: "YES", source: "rule" });
  });

  it("partially overlapping rules: higher position wins, ties go to the newer rule", () => {
    const base = rule({ startMin: 14 * 60, endMin: 22 * 60, state: "MAYBE", position: 0, createdAt: 1 });
    const top = rule({ startMin: 18 * 60, endMin: 20 * 60, state: "YES", position: 1, createdAt: 0 });
    const { at } = resolveDay(friday, [base, top]);
    expect(at(15 * 60)?.state).toBe("MAYBE");
    expect(at(18 * 60)?.state).toBe("YES");
    expect(at(20 * 60)?.state).toBe("MAYBE");

    const older = rule({ state: "NO", createdAt: 1 });
    const newer = rule({ state: "YES", createdAt: 2 });
    expect(resolveDay(friday, [newer, older]).at(19 * 60)?.state).toBe("YES");
  });

  it("respects validFrom / validUntil and paused", () => {
    expect(resolveDay(friday, [rule({ validFrom: "2026-12-12" })]).at(19 * 60)?.state).toBe("UNSET");
    expect(resolveDay(friday, [rule({ validUntil: "2026-12-10" })]).at(19 * 60)?.state).toBe("UNSET");
    expect(resolveDay(friday, [rule({ validFrom: friday, validUntil: friday })]).at(19 * 60)?.state).toBe("YES");
    expect(resolveDay(friday, [rule({ paused: true })]).at(19 * 60)?.state).toBe("UNSET");
  });

  it("handles rules running until midnight (endMin = 1440) without leaking into the next day", () => {
    const r = rule({ startMin: 22 * 60, endMin: 1440 });
    expect(resolveDay(friday, [r]).at(23 * 60 + 30)?.state).toBe("YES");
    expect(resolveDay("2026-12-12", [r]).at(0)?.state).toBe("UNSET");
  });

  it("evaluates rules in their own time zone", () => {
    // 18:00 in London = 19:00 in Zurich (winter)
    const london = rule({ timezone: "Europe/London", startMin: 18 * 60, endMin: 19 * 60 });
    const { at } = resolveDay(friday, [london]);
    expect(at(18 * 60 + 30)?.state).toBe("UNSET");
    expect(at(19 * 60)?.state).toBe("YES");
    expect(at(20 * 60)?.state).toBe("UNSET");
  });

  describe("DST transitions (Europe/Zurich)", () => {
    const sunday = weekdayBit(7);

    it("keeps wall-clock times across spring-forward and skips the missing hour", () => {
      const r = rule({ weekdays: sunday, startMin: 60, endMin: 4 * 60 });
      const { at, res } = resolveDay("2026-03-29", [r]);
      expect(at(60)?.state).toBe("YES");
      expect(at(120)).toBeUndefined(); // 02:00 does not exist
      expect(at(180)?.state).toBe("YES");
      expect(at(240)?.state).toBe("UNSET");
      // 01:00, 01:30, 03:00, 03:30 → 4 slots, not 6
      expect(res.states.filter((s) => s === "YES")).toHaveLength(4);
    });

    it("applies to both occurrences of the repeated hour on fall-back", () => {
      const r = rule({ weekdays: sunday, startMin: 120, endMin: 180, state: "MAYBE" });
      const { res } = resolveDay("2026-10-25", [r]);
      expect(res.states.filter((s) => s === "MAYBE")).toHaveLength(4); // 2× 02:00, 2× 02:30
    });

    it("an evening rule keeps its local time on both sides of the change", () => {
      const r = rule({ weekdays: sunday, startMin: 20 * 60, endMin: 21 * 60 });
      for (const date of ["2026-03-22", "2026-03-29", "2026-10-25", "2026-11-01"]) {
        const { at } = resolveDay(date, [r]);
        expect(at(20 * 60)?.state, date).toBe("YES");
        expect(at(21 * 60)?.state, date).toBe("UNSET");
      }
    });
  });
});

describe("every X weeks", () => {
  const biweekly = (r: Partial<RuleInput> = {}) =>
    rule({ intervalWeeks: 2, anchorDate: "2026-12-09", ...r }); // anchor: any day of the week of Mon 2026-12-07

  it("applies in the anchor week and every second week after it", () => {
    expect(resolveDay("2026-12-11", [biweekly()]).at(19 * 60)?.state).toBe("YES");
    expect(resolveDay("2026-12-18", [biweekly()]).at(19 * 60)?.state).toBe("UNSET");
    expect(resolveDay("2026-12-25", [biweekly()]).at(19 * 60)?.state).toBe("YES");
    expect(resolveDay("2027-01-08", [biweekly()]).at(19 * 60)?.state).toBe("YES");
  });

  it("does not apply before the first week", () => {
    expect(resolveDay("2026-11-27", [biweekly()]).at(19 * 60)?.state).toBe("UNSET");
  });

  it("supports longer intervals across year boundaries", () => {
    const every3 = rule({ intervalWeeks: 3, anchorDate: "2026-12-11" });
    const fridays = ["2026-12-11", "2026-12-18", "2026-12-25", "2027-01-01", "2027-01-08"];
    expect(fridays.map((d) => resolveDay(d, [every3]).at(19 * 60)?.state)).toEqual(["YES", "UNSET", "UNSET", "YES", "UNSET"]);
  });

  it("keeps working across DST changes", () => {
    const sundays = rule({ weekdays: weekdayBit(7), intervalWeeks: 2, anchorDate: "2026-10-25" });
    expect(resolveDay("2026-10-25", [sundays]).at(19 * 60)?.state).toBe("YES");
    expect(resolveDay("2026-11-01", [sundays]).at(19 * 60)?.state).toBe("UNSET");
    expect(resolveDay("2026-11-08", [sundays]).at(19 * 60)?.state).toBe("YES");
  });

  it("weekIndex is Monday-based", () => {
    expect(weekIndex("2026-12-07")).toBe(weekIndex("2026-12-13"));
    expect(weekIndex("2026-12-14")).toBe(weekIndex("2026-12-07") + 1);
  });
});
