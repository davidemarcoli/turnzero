"use client";

import { StickyNoteIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import type { SlotScore } from "@/lib/heatmap";
import { cn } from "@/lib/utils";
import { STATE_BG } from "./colors";
import { buildDayIndex } from "./grid-model";
import type { Brush, CalendarMode, CellRef, RangeData, RangeMember } from "./types";
import { useCalendarFormat } from "./use-format";
import { STATE_CODE } from "@/lib/availability";

export type SlotSnapshot = { instant: number; state: string; source: string };

type Point = { day: number; row: number };

export type WeekGridProps = {
  data: RangeData;
  rows: number[];
  mode: CalendarMode;
  me: RangeMember | undefined;
  scores: SlotScore[];
  brush: Brush;
  /** Whether touch input paints (mouse/pen always paint in edit mode). */
  touchPaint: boolean;
  today: string;
  selected: CellRef | null;
  onStroke: (slots: SlotSnapshot[], brush: Brush) => void;
  onCellClick: (cell: CellRef, el: HTMLElement) => void;
  onDayHeaderClick?: (date: string) => void;
  dayHasNote?: (date: string) => boolean;
  renderDayOverlay?: (date: string, rows: number[]) => React.ReactNode;
  /** Render only these day indices (phones show one day of the fetched week). */
  dayIndices?: number[];
  /** Hide the built-in day header (phones use the week strip instead). */
  hideHeader?: boolean;
};

export function WeekGrid(props: WeekGridProps) {
  const { data, rows, mode, me, brush, touchPaint } = props;
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const dayIndex = useMemo(() => buildDayIndex(data), [data]);
  const shown = useMemo(
    () => (props.dayIndices ?? data.days.map((_, i) => i)).filter((i) => data.days[i]).map((i) => [i, data.days[i]] as const),
    [data.days, props.dayIndices],
  );
  const [anchor, setAnchor] = useState<Point | null>(null);
  const [current, setCurrent] = useState<Point | null>(null);
  const activePointer = useRef<number | null>(null);
  // Refs mirror the stroke state so handlers never read stale values between fast events.
  const stroke = useRef<{ anchor: Point; current: Point } | null>(null);
  const editing = mode === "edit";

  const pointFromEvent = useCallback((x: number, y: number): Point | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-row]");
    if (!el) return null;
    return { day: Number(el.dataset.day), row: Number(el.dataset.row) };
  }, []);

  /** Instants covered by the rectangle anchor→current (with their current codes). */
  const strokeSlots = useCallback(
    (a: Point, b: Point): SlotSnapshot[] => {
      if (!me) return [];
      const result: SlotSnapshot[] = [];
      const [d0, d1] = [Math.min(a.day, b.day), Math.max(a.day, b.day)];
      const [r0, r1] = [Math.min(a.row, b.row), Math.max(a.row, b.row)];
      for (let d = d0; d <= d1; d++) {
        for (let r = r0; r <= r1; r++) {
          const idxs = dayIndex[d]?.get(rows[r]);
          if (!idxs) continue;
          for (const i of idxs) {
            result.push({ instant: data.instants[i], state: me.states[i], source: me.sources?.[i] ?? "-" });
          }
        }
      }
      return result;
    },
    [data.instants, dayIndex, me, rows],
  );

  const preview = useMemo(() => {
    if (!anchor || !current) return null;
    return new Set(strokeSlots(anchor, current).map((s) => s.instant));
  }, [anchor, current, strokeSlots]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editing || e.button !== 0) return;
    if (e.pointerType === "touch" && !touchPaint) return;
    const p = pointFromEvent(e.clientX, e.clientY);
    if (!p) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-released pointers cannot be captured – painting still works.
    }
    activePointer.current = e.pointerId;
    stroke.current = { anchor: p, current: p };
    setAnchor(p);
    setCurrent(p);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== e.pointerId) return;
    const p = pointFromEvent(e.clientX, e.clientY);
    const s = stroke.current;
    if (p && s && (p.day !== s.current.day || p.row !== s.current.row)) {
      s.current = p;
      setCurrent(p);
    }
  };
  const endStroke = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (activePointer.current !== e.pointerId) return;
    activePointer.current = null;
    const s = stroke.current;
    stroke.current = null;
    if (commit && s) props.onStroke(strokeSlots(s.anchor, s.current), brush);
    setAnchor(null);
    setCurrent(null);
  };

  const previewCode = brush === "RESET" ? null : STATE_CODE[brush];
  const heatLabel = useCallback((level: SlotScore["level"]) => t(`heat.${level}`), [t]);
  const gapLabel = t("calendar.dstGap");

  return (
    <div
      className="relative min-w-0 flex-1 overflow-auto overscroll-contain"
      data-testid="week-grid"
      data-mode={mode}
    >
      {/* Day header */}
      {!props.hideHeader && (
      <div className="sticky top-0 z-20 flex border-b bg-background/95 backdrop-blur">
        <div className="sticky left-0 z-10 w-12 shrink-0 bg-background/95 sm:w-14" />
        {shown.map(([, d]) => {
          const isToday = d.date === props.today;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => props.onDayHeaderClick?.(d.date)}
              className="group flex min-w-0 flex-1 flex-col items-center gap-0.5 border-l border-(--grid-line) py-2 text-xs transition-colors hover:bg-muted/50"
              data-testid={`day-header-${d.date}`}
            >
              <span className="text-muted-foreground uppercase">{fmt.date(d.date, { weekday: "short" })}</span>
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
                  isToday && "bg-primary text-primary-foreground",
                )}
              >
                {fmt.date(d.date, { day: "numeric" })}
              </span>
              <span className="h-3">
                {props.dayHasNote?.(d.date) && (
                  <StickyNoteIcon className="size-3 text-muted-foreground" aria-label="Note" />
                )}
              </span>
            </button>
          );
        })}
      </div>
      )}

      {/* Body */}
      <div
        className={cn("flex select-none", editing && touchPaint && "touch-none")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endStroke(e, true)}
        onPointerCancel={(e) => endStroke(e, false)}
      >
        <div className="sticky left-0 z-10 w-12 shrink-0 bg-background sm:w-14" aria-hidden>
          {rows.map((m) => (
            <div key={m} className="relative h-(--row-h)">
              {m % 60 === 0 && (
                <span className="absolute -top-2 right-2 text-[11px] text-muted-foreground tabular-nums">
                  {m === rows[0] ? "" : fmt.time(m)}
                </span>
              )}
            </div>
          ))}
        </div>
        {shown.map(([dayIdx, d]) => (
          <div key={d.date} className="relative min-w-0 flex-1 border-l border-(--grid-line)">
            {rows.map((m, rowIdx) => {
              const i = dayIndex[dayIdx].get(m)?.[0];
              const instant = i == null ? undefined : data.instants[i];
              return (
                <Cell
                  key={m}
                  dayIdx={dayIdx}
                  rowIdx={rowIdx}
                  localMin={m}
                  date={d.date}
                  instantIdx={i}
                  mode={mode}
                  me={me}
                  score={i == null ? undefined : props.scores[i]}
                  previewCode={
                    preview && instant != null && preview.has(instant) ? (previewCode ?? "reset") : undefined
                  }
                  selected={props.selected?.day === dayIdx && props.selected.localMin === m}
                  onClick={props.onCellClick}
                  label={
                    mode === "heatmap"
                      ? `${fmt.date(d.date, { weekday: "short", day: "numeric", month: "short" })} ${fmt.time(m)}`
                      : undefined
                  }
                  heatLabel={heatLabel}
                  gapLabel={gapLabel}
                />
              );
            })}
            {props.renderDayOverlay?.(d.date, rows)}
          </div>
        ))}
      </div>
    </div>
  );
}

type CellProps = {
  dayIdx: number;
  rowIdx: number;
  localMin: number;
  date: string;
  instantIdx: number | undefined;
  mode: CalendarMode;
  me: RangeMember | undefined;
  score: SlotScore | undefined;
  previewCode: string | undefined;
  selected: boolean;
  onClick: (cell: CellRef, el: HTMLElement) => void;
  label?: string;
  heatLabel: (level: SlotScore["level"]) => string;
  gapLabel: string;
};

const Cell = memo(function Cell(p: CellProps) {
  const hourEnd = (p.localMin + 30) % 60 === 0;
  const base = cn(
    "relative block h-(--row-h) w-full border-b",
    hourEnd ? "border-(--grid-line-strong)" : "border-dashed border-(--grid-line)",
  );
  const data = { "data-day": p.dayIdx, "data-row": p.rowIdx, "data-min": p.localMin, "data-date": p.date };

  if (p.instantIdx == null) {
    return <div {...data} className={cn(base, "slot-gap")} title={p.gapLabel} />;
  }

  if (p.mode === "heatmap") {
    const score = p.score!;
    const pct = score.level === "good" ? Math.round(55 + 45 * score.intensity) : 100;
    return (
      <button
        type="button"
        {...data}
        data-level={score.level}
        aria-label={`${p.label} – ${p.heatLabel(score.level)}`}
        onClick={(e) => p.onClick({ day: p.dayIdx, localMin: p.localMin }, e.currentTarget)}
        className={cn(
          base,
          "cursor-pointer outline-none transition-[filter] hover:brightness-95 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-125",
          p.selected && "z-10 ring-2 ring-foreground ring-inset",
        )}
        style={
          score.level === "empty"
            ? undefined
            : { backgroundColor: `color-mix(in oklch, var(--heat-${score.level}) ${pct}%, transparent)` }
        }
      />
    );
  }

  const code = p.me?.states[p.instantIdx] ?? "-";
  const source = p.me?.sources?.[p.instantIdx] ?? "-";
  const preview = p.previewCode;
  const shown = preview === "reset" ? null : (preview ?? code);
  return (
    <div
      {...data}
      data-state={code}
      data-source={source}
      className={cn(
        base,
        "cursor-crosshair",
        shown ? STATE_BG[shown] : "",
        !preview && source === "r" && "slot-rule",
        !preview && source === "o" && code === "-" && "slot-unset-override",
        preview && "ring-1 ring-foreground/40 ring-inset",
        preview === "reset" && "bg-muted",
      )}
    />
  );
});
