"use client";

import { BrushIcon, CheckIcon, CloudAlertIcon, Loader2Icon, RepeatIcon, Undo2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { STATE_BG } from "./colors";
import { BRUSHES, type Brush } from "./types";
import type { SaveStatus } from "./use-availability-editor";
import { STATE_CODE } from "@/lib/availability";

type Props = {
  brush: Brush;
  onBrush: (b: Brush) => void;
  canUndo: boolean;
  onUndo: () => void;
  status: SaveStatus;
  onOpenRules: () => void;
  /** Mobile only: explicit paint mode toggle. */
  touchPaint?: boolean;
  onTouchPaint?: (v: boolean) => void;
  variant: "inline" | "bottom";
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

export function SaveIndicator({ status }: { status: SaveStatus }) {
  const t = useTranslations("calendar");
  if (status === "idle") return null;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite" data-testid="save-status" data-status={status}>
      {status === "saving" && <Loader2Icon className="size-3.5 animate-spin" />}
      {status === "saved" && <CheckIcon className="size-3.5" />}
      {status === "error" && <CloudAlertIcon className="size-3.5 text-destructive" />}
      <span className="max-sm:sr-only">
        {status === "saving" ? t("saving") : status === "saved" ? t("saved") : t("saveError")}
      </span>
    </span>
  );
}

export function PaintToolbar(props: Props) {
  const t = useTranslations();
  const bottom = props.variant === "bottom";

  const brushes = (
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
                  "flex h-11 items-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm transition-colors hover:bg-muted sm:h-8",
                  props.brush === b && "border-border bg-muted font-medium shadow-xs",
                  bottom && "flex-1 flex-col justify-center gap-1 px-1 text-[11px] sm:flex-row",
                )}
              />
            }
          >
            <BrushSwatch brush={b} />
            <span className={cn(!bottom && "max-lg:sr-only")}>{t(`states.${b}`)}</span>
            {!bottom && <kbd className="hidden text-[10px] text-muted-foreground xl:inline">{i + 1}</kbd>}
          </TooltipTrigger>
          <TooltipContent>
            {b === "RESET" ? t("states.RESET_hint") : b === "UNSET" ? t("states.UNSET_hint") : t(`states.${b}`)}
            {` (${i + 1})`}
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  );

  const actions = (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon-lg"
        className="size-11 sm:size-8"
        disabled={!props.canUndo}
        onClick={props.onUndo}
        aria-label={t("calendar.undo")}
        title={`${t("calendar.undo")} (Ctrl+Z)`}
        data-testid="undo"
      >
        <Undo2Icon />
      </Button>
      <Button variant="outline" className="h-11 sm:h-8" onClick={props.onOpenRules} data-testid="open-rules">
        <RepeatIcon />
        <span className="max-sm:sr-only">{t("calendar.rules")}</span>
      </Button>
    </div>
  );

  if (!bottom) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {brushes}
        <div className="h-5 w-px bg-border" />
        {actions}
        <SaveIndicator status={props.status} />
      </div>
    );
  }

  return (
    <div className="sticky bottom-0 z-30 border-t bg-background/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur">
      <div className="flex items-center gap-2">
        <Button
          variant={props.touchPaint ? "default" : "outline"}
          className="h-11"
          onClick={() => props.onTouchPaint?.(!props.touchPaint)}
          aria-pressed={props.touchPaint}
          data-testid="paint-toggle"
        >
          <BrushIcon />
          {t("calendar.paintMode")}
        </Button>
        <SaveIndicator status={props.status} />
        <div className="ml-auto">{actions}</div>
      </div>
      {props.touchPaint ? (
        <div className="mt-2">{brushes}</div>
      ) : (
        <p className="mt-1 text-center text-xs text-muted-foreground">{t("calendar.paintHintTouch")}</p>
      )}
    </div>
  );
}
