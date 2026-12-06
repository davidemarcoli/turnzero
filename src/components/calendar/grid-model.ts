import { countStates, scoreSlot, type HeatmapConfig, type SlotScore } from "@/lib/heatmap";
import type { RangeData, RangeMember } from "./types";

export type DayIndex = Map<number, number[]>;

/** localMin → instant indices, per visible day. */
export function buildDayIndex(data: RangeData): DayIndex[] {
  return data.days.map((d) => new Map(d.slots.map((s) => [s.m, s.i])));
}

export function scoreInstants(
  instantCount: number,
  members: RangeMember[],
  config: HeatmapConfig,
): SlotScore[] {
  const scores: SlotScore[] = new Array(instantCount);
  for (let i = 0; i < instantCount; i++) {
    scores[i] = scoreSlot(
      countStates(members.map((m) => m.states[i])),
      config,
    );
  }
  return scores;
}

/** Contiguous block (same day) around `localMin` where every member's state is unchanged. */
export function findBlock(
  data: RangeData,
  dayIdx: number,
  localMin: number,
  members: RangeMember[],
): { startMin: number; endMin: number; startInstant: number; endInstant: number } {
  const slots = data.days[dayIdx].slots;
  const pos = slots.findIndex((s) => s.m === localMin);
  const vector = (p: number) => members.map((m) => m.states[slots[p].i[0]]).join("");
  const target = vector(pos);
  let a = pos;
  let b = pos;
  while (a > 0 && slots[a - 1].m === slots[a].m - 30 && vector(a - 1) === target) a--;
  while (b < slots.length - 1 && slots[b + 1].m === slots[b].m + 30 && vector(b + 1) === target) b++;
  const lastInstants = slots[b].i;
  return {
    startMin: slots[a].m,
    endMin: slots[b].m + 30,
    startInstant: data.instants[slots[a].i[0]],
    endInstant: data.instants[lastInstants[lastInstants.length - 1]] + 30 * 60_000,
  };
}
