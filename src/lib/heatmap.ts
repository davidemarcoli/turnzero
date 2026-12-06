/**
 * Heatmap scoring – deterministic, side-effect free, shared by server and client.
 */

export type HeatmapConfig = {
  /** Players needed for a game. `null` = every member of the reference set. */
  minPlayers: number | null;
  /** "Almost everyone": slot is still GOOD when at most this many members are not YES/MAYBE. */
  maxMissingForGood: number;
};

export const DEFAULT_HEATMAP_CONFIG: HeatmapConfig = {
  minPlayers: null,
  maxMissingForGood: 0,
};

export type SlotCounts = { yes: number; maybe: number; no: number; unset: number };

export const HEATMAP_LEVELS = ["optimal", "good", "uncertain", "unavailable", "empty"] as const;
export type HeatmapLevel = (typeof HEATMAP_LEVELS)[number];

export type SlotScore = {
  level: HeatmapLevel;
  /** 0..1, (yes + ½·maybe) / members – used for shading within a level. */
  intensity: number;
};

export function normalizeHeatmapConfig(cfg: Partial<HeatmapConfig> | null | undefined): HeatmapConfig {
  return {
    minPlayers:
      cfg?.minPlayers == null ? null : Math.max(1, Math.floor(cfg.minPlayers)),
    maxMissingForGood: Math.max(0, Math.floor(cfg?.maxMissingForGood ?? 0)),
  };
}

export function scoreSlot(counts: SlotCounts, config: HeatmapConfig): SlotScore {
  const { yes, maybe, no, unset } = counts;
  const total = yes + maybe + no + unset;
  if (total === 0 || unset === total) return { level: "empty", intensity: 0 };

  const intensity = (yes + maybe * 0.5) / total;
  const required = Math.min(config.minPlayers ?? total, total);
  const committed = yes + maybe;

  if (yes >= required) return { level: "optimal", intensity };

  const almostEveryone =
    config.maxMissingForGood > 0 &&
    committed >= total - config.maxMissingForGood &&
    committed >= Math.min(config.minPlayers ?? 1, total);
  if (committed >= required || almostEveryone) return { level: "good", intensity };

  if (unset > 0 && committed + unset >= required) return { level: "uncertain", intensity };

  return { level: "unavailable", intensity };
}

/** Count states from a list of single-character codes (see `STATE_CODE`). */
export function countStates(states: Iterable<string>): SlotCounts {
  const c: SlotCounts = { yes: 0, maybe: 0, no: 0, unset: 0 };
  for (const s of states) {
    if (s === "Y") c.yes++;
    else if (s === "M") c.maybe++;
    else if (s === "N") c.no++;
    else c.unset++;
  }
  return c;
}
