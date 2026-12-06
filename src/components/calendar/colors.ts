import type { HeatmapLevel } from "@/lib/heatmap";

export const STATE_BG: Record<string, string> = {
  Y: "bg-yes",
  M: "bg-maybe",
  N: "bg-no",
  "-": "",
};

export const HEAT_BG: Record<HeatmapLevel, string> = {
  optimal: "bg-heat-optimal",
  good: "bg-heat-good",
  uncertain: "bg-heat-uncertain",
  unavailable: "bg-heat-unavailable",
  empty: "",
};

export const HEAT_ORDER: Record<HeatmapLevel, number> = {
  optimal: 4,
  good: 3,
  uncertain: 2,
  unavailable: 1,
  empty: 0,
};
