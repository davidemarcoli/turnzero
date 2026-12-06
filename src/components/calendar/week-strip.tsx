"use client";

import { StickyNoteIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { HeatmapLevel, SlotScore } from "@/lib/heatmap";
import { cn } from "@/lib/utils";
import { HEAT_BG, HEAT_ORDER } from "./colors";
import { buildDayIndex } from "./grid-model";
import type { CalendarMode, RangeData, RangeMember } from "./types";
import { useCalendarFormat } from "./use-format";

/**
 * Phone day picker: the 7 days of the fetched week with a status dot each, plus the selected
 * day's full date and its note.
 */
export function WeekStrip({
  data,
  rows,
  scores,
  mode,
  me,
  selected,
  today,
  onSelect,
  note,
  onNote,
}: {
  data: RangeData;
  rows: number[];
  scores: SlotScore[];
  mode: CalendarMode;
  me: RangeMember | undefined;
  selected: string;
  today: string;
  onSelect: (date: string) => void;
  note: string | undefined;
  onNote?: () => void;
}) {
  const t = useTranslations("calendar");
  const fmt = useCalendarFormat();
  const dayIndex = useMemo(() => buildDayIndex(data), [data]);

  const dots = data.days.map((d, dayIdx) => {
    const idxs = rows.map((m) => dayIndex[dayIdx].get(m)?.[0]).filter((i): i is number => i != null);
    if (mode === "edit") return idxs.some((i) => me?.states[i] && me.states[i] !== "-") ? "mine" : null;
    const best = idxs.reduce<HeatmapLevel>((acc, i) => (HEAT_ORDER[scores[i].level] > HEAT_ORDER[acc] ? scores[i].level : acc), "empty");
    return best === "empty" ? null : best;
  });

  return (
    <div className="border-b px-2 pb-2" data-testid="week-strip">
      <div className="grid grid-cols-7 gap-1" role="tablist">
        {data.days.map((d, i) => {
          const active = d.date === selected;
          const dot = dots[i];
          return (
            <button
              key={d.date}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(d.date)}
              data-testid={`strip-${d.date}`}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs transition-colors",
                active ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              <span className={cn("uppercase", !active && "text-muted-foreground")}>
                {fmt.date(d.date, { weekday: "narrow" })}
              </span>
              <span
                className={cn(
                  "text-base leading-none font-semibold tabular-nums",
                  d.date === today && !active && "text-session",
                )}
              >
                {fmt.date(d.date, { day: "numeric" })}
              </span>
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  !dot && "invisible",
                  dot === "mine" ? (active ? "bg-primary-foreground" : "bg-foreground/60") : dot && HEAT_BG[dot],
                )}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex min-h-9 items-center gap-2 px-1">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">
            {fmt.date(selected, { weekday: "long", day: "numeric", month: "long" })}
          </div>
          {note && <div className="truncate text-xs text-muted-foreground">{note}</div>}
        </div>
        {onNote && (
          <button
            type="button"
            onClick={onNote}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-muted",
              note && "text-foreground",
            )}
            data-testid={`day-header-${selected}`}
          >
            <StickyNoteIcon className={cn("size-4", note && "fill-current/20")} aria-label="Note" />
            {t("note")}
          </button>
        )}
      </div>
    </div>
  );
}
