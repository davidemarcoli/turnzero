"use client";

import { useTranslations } from "next-intl";
import { HEATMAP_LEVELS } from "@/lib/heatmap";
import { cn } from "@/lib/utils";
import { HEAT_BG } from "./colors";
import type { CalendarMode } from "./types";

export function Legend({ mode }: { mode: CalendarMode }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label={t("calendar.legend")}>
      {mode === "heatmap" ? (
        HEATMAP_LEVELS.filter((l) => l !== "empty").map((l) => (
          <span key={l} className="flex items-center gap-1.5">
            <span className={cn("size-3 rounded-[3px] ring-1 ring-foreground/10", HEAT_BG[l])} />
            {t(`heat.${l}`)}
          </span>
        ))
      ) : (
        <>
          <span className="flex items-center gap-1.5">
            <span className="slot-rule size-3 rounded-[3px] bg-yes ring-1 ring-foreground/10" />
            {t("calendar.fromRule")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-yes ring-1 ring-foreground/10" />
            {t("calendar.override")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="slot-unset-override size-3 rounded-[3px] ring-1 ring-foreground/10" />
            {t("states.UNSET")}
          </span>
        </>
      )}
    </div>
  );
}
