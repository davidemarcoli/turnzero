"use client";

import { CalendarCheckIcon } from "lucide-react";
import { useMemo } from "react";
import type { SlotScore } from "@/lib/heatmap";
import { cn } from "@/lib/utils";
import { HEAT_BG, HEAT_ORDER, STATE_BG } from "./colors";
import { buildDayIndex } from "./grid-model";
import type { CalendarMode, RangeData, RangeMember } from "./types";
import { useCalendarFormat } from "./use-format";

type Props = {
  data: RangeData;
  rows: number[];
  scores: SlotScore[];
  mode: CalendarMode;
  me: RangeMember | undefined;
  month: string; // any date in the displayed month
  today: string;
  onDayClick: (date: string) => void;
  confirmedOn?: (date: string) => number;
  dayHasNote?: (date: string) => boolean;
};

export function MonthGrid({ data, rows, scores, mode, me, month, today, onDayClick, confirmedOn, dayHasNote }: Props) {
  const fmt = useCalendarFormat();
  const dayIndex = useMemo(() => buildDayIndex(data), [data]);
  const monthPrefix = month.slice(0, 7);

  const cells = data.days.map((d, dayIdx) => {
    const strip = rows.map((m) => dayIndex[dayIdx].get(m)?.[0]);
    const best = strip.reduce<SlotScore["level"]>((acc, i) => {
      if (i == null) return acc;
      const l = scores[i].level;
      return HEAT_ORDER[l] > HEAT_ORDER[acc] ? l : acc;
    }, "empty");
    return { d, strip, best };
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto p-2 sm:p-4" data-testid="month-grid">
      <div className="grid grid-cols-7 gap-px pb-1 text-center text-xs text-muted-foreground uppercase">
        {data.days.slice(0, 7).map((d) => (
          <div key={d.date}>{fmt.date(d.date, { weekday: "short" })}</div>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-fr grid-cols-7 gap-1">
        {cells.map(({ d, strip, best }) => {
          const inMonth = d.date.startsWith(monthPrefix);
          const confirmed = confirmedOn?.(d.date) ?? 0;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => onDayClick(d.date)}
              data-testid={`month-day-${d.date}`}
              data-best={best}
              className={cn(
                "flex min-h-16 flex-col gap-1 rounded-lg border p-1.5 text-left transition-colors hover:bg-muted/50",
                !inMonth && "opacity-45",
                confirmed > 0 && "border-session ring-1 ring-session",
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums",
                    d.date === today && "bg-primary text-primary-foreground",
                  )}
                >
                  {fmt.date(d.date, { day: "numeric" })}
                </span>
                <span className="flex items-center gap-1">
                  {dayHasNote?.(d.date) && <span className="size-1.5 rounded-full bg-muted-foreground" />}
                  {confirmed > 0 && <CalendarCheckIcon className="size-3.5 text-session" />}
                </span>
              </div>
              <div className="mt-auto flex h-2 overflow-hidden rounded-sm bg-muted/60">
                {strip.map((i, k) => (
                  <span
                    key={k}
                    className={cn(
                      "h-full flex-1",
                      i == null
                        ? ""
                        : mode === "edit"
                          ? STATE_BG[me?.states[i] ?? "-"]
                          : HEAT_BG[scores[i].level],
                    )}
                  />
                ))}
              </div>
              {mode === "heatmap" && best !== "empty" && (
                <span className={cn("h-1 rounded-full", HEAT_BG[best])} aria-hidden />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
