"use client";

import { useMutation } from "@tanstack/react-query";
import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef } from "react";
import { APP_NAME } from "@/config/app";
import { useTRPC } from "@/lib/trpc/client";

/** First visible element for a selector (several toolbars exist for desktop/mobile). */
function visible(selector: string): Element | undefined {
  return Array.from(document.querySelectorAll(selector)).find((el) => el.getClientRects().length > 0);
}

function waitFor(selector: string, timeoutMs = 3000): Promise<Element | undefined> {
  return new Promise((resolve) => {
    const started = performance.now();
    const tick = () => {
      const el = visible(selector);
      if (el || performance.now() - started > timeoutMs) resolve(el);
      else requestAnimationFrame(tick);
    };
    tick();
  });
}

const GRID = '[data-testid="week-grid"], [data-testid="month-grid"]';
const BRUSHES = '[data-tour="brushes"], [data-testid="paint-toggle"]';

/**
 * Guided walkthrough of the calendar. Switches into "my availability" mode midway so the paint
 * tools can be highlighted, and records completion server-side (also when dismissed early).
 */
export function useCalendarTour({
  autoStart,
  ready,
  enterEditMode,
  touch,
}: {
  autoStart: boolean;
  ready: boolean;
  enterEditMode: () => void;
  touch: boolean;
}) {
  const t = useTranslations("tour");
  const trpc = useTRPC();
  const { mutate: markComplete } = useMutation(trpc.user.completeTour.mutationOptions());
  // Latest callbacks without re-creating `start` (and re-arming the auto-start timer) on every render.
  const latest = useRef({ enterEditMode, touch });
  useEffect(() => {
    latest.current = { enterEditMode, touch };
  });
  const instance = useRef<Driver | null>(null);
  const autoStarted = useRef(false);

  const start = useCallback(() => {
    instance.current?.destroy();
    const step = (
      element: string | undefined,
      key: "welcome" | "heatmap" | "mode" | "brushes" | "rules" | "session" | "done",
      popover: Partial<NonNullable<DriveStep["popover"]>> = {},
    ): DriveStep => ({
      ...(element ? { element: () => visible(element)! } : {}),
      popover: { title: t(`${key}Title`, { app: APP_NAME }), description: t(`${key}Body`), ...popover },
    });
    // After switching modes, going back would need the heatmap again – keep the flow linear.
    const forwardOnly = { showButtons: ["next", "close"] as ("next" | "close")[] };

    const d = driver({
      showProgress: true,
      progressText: t("progress", { current: "{{current}}", total: "{{total}}" }),
      nextBtnText: t("next"),
      prevBtnText: t("prev"),
      doneBtnText: t("done"),
      popoverClass: "turnzero-tour",
      stagePadding: 6,
      stageRadius: 10,
      overlayOpacity: 0.55,
      smoothScroll: true,
      disableActiveInteraction: true,
      steps: [
        step(undefined, "welcome"),
        // On phones the grid fills the viewport, leaving no room for an attached popover – center it.
        step(window.matchMedia("(min-width: 640px)").matches ? GRID : undefined, "heatmap"),
        step('[data-testid="mode-edit"]', "mode", {
          // Switch modes, then continue once the paint tools are rendered.
          onNextClick: async () => {
            latest.current.enterEditMode();
            await waitFor(BRUSHES);
            // The toolbar re-renders after the URL change – let the layout settle before measuring.
            await new Promise((r) => setTimeout(r, 250));
            d.moveNext();
          },
        }),
        step(BRUSHES, "brushes", { ...forwardOnly, description: latest.current.touch ? t("brushesBodyTouch") : t("brushesBody") }),
        step('[data-testid="open-rules"]', "rules", forwardOnly),
        step('[data-testid="new-session"]', "session", forwardOnly),
        step(undefined, "done", forwardOnly),
      ],
      onDestroyed: () => {
        instance.current = null;
        markComplete();
      },
    });
    instance.current = d;
    d.drive();
  }, [markComplete, t]);

  useEffect(() => {
    if (!autoStart || !ready || autoStarted.current) return;
    // Let the grid paint first so the highlight lands on the final layout.
    const id = window.setTimeout(() => {
      autoStarted.current = true;
      start();
    }, 400);
    return () => window.clearTimeout(id);
  }, [autoStart, ready, start]);

  useEffect(() => () => instance.current?.destroy(), []);

  return { start };
}
