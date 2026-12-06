"use client";

import { CheckIcon, CloudAlertIcon, HandIcon, Loader2Icon, RepeatIcon, Undo2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { STATE_CODE } from "@/lib/availability";
import { cn } from "@/lib/utils";
import { STATE_BG } from "./colors";
import { BRUSHES, type Brush } from "./types";
import type { SaveStatus } from "./use-availability-editor";

type CommonProps = {
  brush: Brush;
  onBrush: (b: Brush) => void;
  canUndo: boolean;
  onUndo: () => void;
  status: SaveStatus;
  onOpenRules: () => void;
};

export function BrushSwatch({ brush, className }: { brush: Brush; className?: string }) {
  return (
    <span
      className={cn(
        "size-3.5 shrink-0 rounded-[4px] ring-1 ring-foreground/15",
        brush === "UNSET" && "slot-unset-override bg-background opacity-100",
        brush === "RESET" && "slot-rule bg-muted",
        brush !== "UNSET" && brush !== "RESET" && STATE_BG[STATE_CODE[brush]],
        className,
      )}
    />
  );
}

export function SaveIndicator({ status, compact }: { status: SaveStatus; compact?: boolean }) {
  const t = useTranslations("calendar");
  if (status === "idle") return null;
  return (
    <span
      className="flex items-center gap-1 text-xs text-muted-foreground"
      aria-live="polite"
      data-testid="save-status"
      data-status={status}
    >
      {status === "saving" && <Loader2Icon className="size-3.5 animate-spin" />}
      {status === "saved" && <CheckIcon className="size-3.5" />}
      {status === "error" && <CloudAlertIcon className="size-3.5 text-destructive" />}
      <span className={cn(compact && "sr-only")}>
        {status === "saving" ? t("saving") : status === "saved" ? t("saved") : t("saveError")}
      </span>
    </span>
  );
}

/** Desktop: inline brush toolbar with tooltips and keyboard hints. */
export function PaintToolbar(props: CommonProps) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={t("calendar.paintMode")} data-tour="brushes" className="flex items-center gap-1">
        {BRUSHES.map((b, i) => (
          <Tooltip key={b}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  role="radio"
                  aria-checked={props.brush === b}
                  data-testid={`brush-${b}`}
                  onClick={() => props.onBrush(b)}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm transition-colors hover:bg-muted",
                    props.brush === b && "border-border bg-muted font-medium shadow-xs",
                  )}
                />
              }
            >
              <BrushSwatch brush={b} />
              <span className="max-lg:sr-only">{t(`states.${b}`)}</span>
              <kbd className="hidden text-[10px] text-muted-foreground xl:inline">{i + 1}</kbd>
            </TooltipTrigger>
            <TooltipContent>
              {b === "RESET" ? t("states.RESET_hint") : b === "UNSET" ? t("states.UNSET_hint") : t(`states.${b}`)}
              {` (${i + 1})`}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <div className="h-5 w-px bg-border" />
      <Button
        variant="ghost"
        size="icon"
        disabled={!props.canUndo}
        onClick={props.onUndo}
        aria-label={t("calendar.undo")}
        title={`${t("calendar.undo")} (Ctrl+Z)`}
        data-testid="undo"
      >
        <Undo2Icon />
      </Button>
      <Button variant="outline" className="h-8" onClick={props.onOpenRules} data-testid="open-rules">
        <RepeatIcon />
        {t("calendar.rules")}
      </Button>
      <SaveIndicator status={props.status} />
    </div>
  );
}

/**
 * Phones: bottom tool dock. "Scroll" (hand) is a tool like the brushes, so touch either scrolls
 * or paints – no separate mode toggle. Shown in a focused mode without the tab bar.
 */
export function PaintDock(
  props: CommonProps & { painting: boolean; onPainting: (v: boolean) => void; onDone: () => void },
) {
  const t = useTranslations();
  const tools = ["HAND", ...BRUSHES] as const;
  const active = props.painting ? props.brush : "HAND";

  return (
    <div
      className="z-30 border-t bg-background px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      data-testid="paint-dock"
    >
      <div className="flex h-11 items-center gap-1">
        <Button
          variant="ghost"
          size="icon-lg"
          className="size-11"
          disabled={!props.canUndo}
          onClick={props.onUndo}
          aria-label={t("calendar.undo")}
          data-testid="undo"
        >
          <Undo2Icon />
        </Button>
        <Button variant="ghost" className="h-11 px-3" onClick={props.onOpenRules} data-testid="open-rules">
          <RepeatIcon />
          {t("calendar.rules")}
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <SaveIndicator status={props.status} compact />
          <Button className="h-10 px-4" onClick={props.onDone} data-testid="paint-done">
            {t("calendar.done")}
          </Button>
        </div>
      </div>
      <div
        role="radiogroup"
        aria-label={t("calendar.paintMode")}
        data-tour="brushes"
        className="mt-1.5 grid grid-cols-6 gap-1 rounded-2xl bg-muted p-1"
      >
        {tools.map((tool) => {
          const selected = active === tool;
          return (
            <button
              key={tool}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={tool === "HAND" ? "tool-HAND" : `brush-${tool}`}
              onClick={() => {
                if (tool === "HAND") return props.onPainting(false);
                props.onBrush(tool);
                props.onPainting(true);
              }}
              className={cn(
                "flex h-14 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl text-[11px] leading-none font-medium text-muted-foreground transition-colors",
                selected && "bg-background text-foreground shadow-sm",
              )}
            >
              {tool === "HAND" ? <HandIcon className="size-4" /> : <BrushSwatch brush={tool} className="size-4" />}
              <span className="max-w-full truncate px-0.5">{t(`statesShort.${tool}`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
