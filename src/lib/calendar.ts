/**
 * Pure calendar/time helpers built on Temporal. All instants are UTC epoch milliseconds.
 * Slots are 30 minutes long and aligned to local half-hours of the display time zone.
 */
import { Temporal } from "temporal-polyfill";

export const SLOT_MINUTES = 30;
export const SLOT_MS = SLOT_MINUTES * 60_000;

/** ISO local date, e.g. "2026-03-29". */
export type ISODate = string;

export type DaySlot = {
  /** Minutes from local midnight (wall clock), 0..1410. */
  localMin: number;
  /** Usually one instant; two on the repeated hour of a DST fall-back day. */
  instants: number[];
};

export type CalendarDay = {
  date: ISODate;
  /** Monday = 1 … Sunday = 7 */
  dayOfWeek: number;
  slots: DaySlot[];
};

export function todayIn(tz: string): ISODate {
  return Temporal.Now.plainDateISO(tz).toString();
}

export function addDays(date: ISODate, days: number): ISODate {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

export function diffDays(from: ISODate, to: ISODate): number {
  return Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to), { largestUnit: "days" }).days;
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: ISODate): ISODate {
  const d = Temporal.PlainDate.from(date);
  return d.subtract({ days: d.dayOfWeek - 1 }).toString();
}

export function startOfMonth(date: ISODate): ISODate {
  return Temporal.PlainDate.from(date).with({ day: 1 }).toString();
}

export function addMonths(date: ISODate, months: number): ISODate {
  return Temporal.PlainDate.from(date).add({ months }).toString();
}

/** 6×7 grid starting on the Monday on/before the 1st of the month. */
export function monthGridStart(date: ISODate): ISODate {
  return startOfWeek(startOfMonth(date));
}

export function dayOfWeek(date: ISODate): number {
  return Temporal.PlainDate.from(date).dayOfWeek;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    Temporal.PlainDate.from(value, { overflow: "reject" });
    return true;
  } catch {
    return false;
  }
}

/** Epoch ms of local midnight (start of day – DST aware). */
export function startOfDayInstant(date: ISODate, tz: string): number {
  return Temporal.PlainDate.from(date).toZonedDateTime({ timeZone: tz }).epochMilliseconds;
}

/**
 * Builds the slot layout for `days` consecutive local dates in `tz`.
 * A spring-forward day has 46 slots (missing local times are absent), a fall-back day 50
 * (the repeated local half-hours are merged into one `DaySlot` with two instants).
 */
export function buildDays(from: ISODate, days: number, tz: string): { days: CalendarDay[]; instants: number[] } {
  const result: CalendarDay[] = [];
  const instants: number[] = [];
  let date = Temporal.PlainDate.from(from);
  for (let i = 0; i < days; i++) {
    const next = date.add({ days: 1 });
    const start = date.toZonedDateTime({ timeZone: tz }).epochMilliseconds;
    const end = next.toZonedDateTime({ timeZone: tz }).epochMilliseconds;
    const byMinute = new Map<number, DaySlot>();
    for (let t = start; t < end; t += SLOT_MS) {
      const z = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
      const localMin = z.hour * 60 + z.minute;
      const existing = byMinute.get(localMin);
      if (existing) existing.instants.push(t);
      else byMinute.set(localMin, { localMin, instants: [t] });
      instants.push(t);
    }
    result.push({
      date: date.toString(),
      dayOfWeek: date.dayOfWeek,
      slots: [...byMinute.values()].sort((a, b) => a.localMin - b.localMin),
    });
    date = next;
  }
  return { days: result, instants };
}

export type LocalParts = { date: ISODate; dayOfWeek: number; minute: number };

/** Memoizing converter from instant → local wall-clock parts for a given zone. */
export function createLocalPartsResolver() {
  const cache = new Map<string, Map<number, LocalParts>>();
  return (instant: number, tz: string): LocalParts => {
    let zoneCache = cache.get(tz);
    if (!zoneCache) cache.set(tz, (zoneCache = new Map()));
    let parts = zoneCache.get(instant);
    if (!parts) {
      const z = Temporal.Instant.fromEpochMilliseconds(instant).toZonedDateTimeISO(tz);
      parts = { date: z.toPlainDate().toString(), dayOfWeek: z.dayOfWeek, minute: z.hour * 60 + z.minute };
      zoneCache.set(instant, parts);
    }
    return parts;
  };
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Local wall-clock HH:MM of an instant in `tz`. */
export function instantToLocalTime(instant: number, tz: string): string {
  const z = Temporal.Instant.fromEpochMilliseconds(instant).toZonedDateTimeISO(tz);
  return formatMinutes(z.hour * 60 + z.minute);
}

/** Instant for a local date + minutes in `tz` (gaps resolve to the later valid time). */
export function localToInstant(date: ISODate, minutes: number, tz: string): number {
  const base = Temporal.PlainDate.from(date).toPlainDateTime({ hour: 0, minute: 0 });
  const dt = base.add({ minutes });
  return dt.toZonedDateTime(tz, { disambiguation: "compatible" }).epochMilliseconds;
}

/** ISO-8601 week number. */
export function isoWeek(date: ISODate): number {
  return Temporal.PlainDate.from(date).weekOfYear ?? 1;
}
