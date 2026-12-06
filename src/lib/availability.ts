/**
 * Effective availability resolution – pure and deterministic.
 *
 * Precedence per 30-minute slot:
 *   1. A date override (including an explicit UNSET) always wins.
 *   2. Otherwise the matching, active recurring rule with the highest `position` wins
 *      (ties: the later-created rule wins).
 *   3. Otherwise the slot is UNSET.
 *
 * Rules are wall-clock based in their own time zone, so they are evaluated per instant by
 * converting it to the rule's local date/weekday/minute. That makes DST transitions correct
 * by construction: non-existent local times have no instant, repeated ones have two.
 */
import { createLocalPartsResolver, type LocalParts } from "./calendar";

export type AvailabilityState = "YES" | "MAYBE" | "NO" | "UNSET";
export type RuleState = Exclude<AvailabilityState, "UNSET">;
export type SlotSource = "override" | "rule" | "none";

export type RuleInput = {
  id: string;
  timezone: string;
  /** Bitmask, Monday = bit 0 … Sunday = bit 6 */
  weekdays: number;
  startMin: number;
  endMin: number;
  state: RuleState;
  validFrom: string | null;
  validUntil: string | null;
  paused: boolean;
  position: number;
  createdAt?: Date | number;
  /** Repeat every N weeks (default 1). */
  intervalWeeks?: number;
  /** Any date in the first week the rule applies (required when intervalWeeks > 1). */
  anchorDate?: string | null;
};

export const STATE_CODE: Record<AvailabilityState, string> = { YES: "Y", MAYBE: "M", NO: "N", UNSET: "-" };
export const CODE_STATE: Record<string, AvailabilityState> = { Y: "YES", M: "MAYBE", N: "NO", "-": "UNSET" };
export const SOURCE_CODE: Record<SlotSource, string> = { override: "o", rule: "r", none: "-" };
export const CODE_SOURCE: Record<string, SlotSource> = { o: "override", r: "rule", "-": "none" };

export const weekdayBit = (dayOfWeek: number) => 1 << (dayOfWeek - 1);

/** Monday-based week number since the Unix epoch for an ISO date (cheap, no Temporal). */
export function weekIndex(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  const days = Date.UTC(y, m - 1, d) / 86_400_000;
  // 1970-01-01 was a Thursday; shifting by 3 days makes weeks start on Monday.
  return Math.floor((days + 3) / 7);
}

export function ruleMatches(rule: RuleInput, local: LocalParts): boolean {
  if (rule.paused) return false;
  if ((rule.weekdays & weekdayBit(local.dayOfWeek)) === 0) return false;
  if (local.minute < rule.startMin || local.minute >= rule.endMin) return false;
  if (rule.validFrom && local.date < rule.validFrom) return false;
  if (rule.validUntil && local.date > rule.validUntil) return false;
  const interval = rule.intervalWeeks ?? 1;
  if (interval > 1 && rule.anchorDate) {
    const weeks = weekIndex(local.date) - weekIndex(rule.anchorDate);
    if (weeks < 0 || weeks % interval !== 0) return false;
  }
  return true;
}

function sortRules(rules: RuleInput[]): RuleInput[] {
  const time = (r: RuleInput) => (r.createdAt == null ? 0 : +r.createdAt);
  // Descending priority, so the first match wins.
  return [...rules].sort((a, b) => b.position - a.position || time(b) - time(a));
}

export type ResolvedSlots = { states: AvailabilityState[]; sources: SlotSource[] };

export function resolveAvailability(
  instants: readonly number[],
  rules: readonly RuleInput[],
  overrides: ReadonlyMap<number, AvailabilityState>,
  localParts: (instant: number, tz: string) => LocalParts = createLocalPartsResolver(),
): ResolvedSlots {
  const sorted = sortRules(rules as RuleInput[]);
  const states: AvailabilityState[] = new Array(instants.length);
  const sources: SlotSource[] = new Array(instants.length);

  for (let i = 0; i < instants.length; i++) {
    const t = instants[i];
    const override = overrides.get(t);
    if (override) {
      states[i] = override;
      sources[i] = "override";
      continue;
    }
    const rule = sorted.find((r) => ruleMatches(r, localParts(t, r.timezone)));
    states[i] = rule ? rule.state : "UNSET";
    sources[i] = rule ? "rule" : "none";
  }
  return { states, sources };
}

export const encodeStates = (states: AvailabilityState[]) => states.map((s) => STATE_CODE[s]).join("");
export const encodeSources = (sources: SlotSource[]) => sources.map((s) => SOURCE_CODE[s]).join("");
