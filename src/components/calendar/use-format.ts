"use client";

import { useFormatter, useLocale, type DateTimeFormatOptions } from "next-intl";
import { useCallback } from "react";

/** Locale-aware formatting of wall-clock values that are not tied to the viewer's time zone. */
export function useCalendarFormat() {
  const format = useFormatter();
  const locale = useLocale();

  const time = useCallback(
    (minutes: number) =>
      format.dateTime(new Date(Date.UTC(2000, 0, 1, 0, minutes)), {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: locale === "de" ? "h23" : undefined,
        timeZone: "UTC",
      }),
    [format, locale],
  );

  const date = useCallback(
    (iso: string, opts: DateTimeFormatOptions) =>
      format.dateTime(new Date(`${iso}T12:00:00Z`), { ...opts, timeZone: "UTC" }),
    [format],
  );

  return { time, date };
}
