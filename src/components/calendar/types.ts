import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/root";

type Outputs = inferRouterOutputs<AppRouter>;
export type RangeData = Outputs["availability"]["range"];
export type RangeMember = RangeData["members"][number];
export type GroupData = Outputs["group"]["get"];

export type Brush = "YES" | "MAYBE" | "NO" | "UNSET" | "RESET";
export const BRUSHES: Brush[] = ["YES", "MAYBE", "NO", "UNSET", "RESET"];

export type CalendarMode = "heatmap" | "edit";
export type CalendarViewKind = "week" | "month";

/** Identifies a cell in the visible grid. */
export type CellRef = { day: number; localMin: number };
