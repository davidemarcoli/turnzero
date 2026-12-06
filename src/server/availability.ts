import "server-only";
import { and, gte, inArray, lt } from "drizzle-orm";
import { resolveAvailability, type AvailabilityState, type ResolvedSlots } from "@/lib/availability";
import { createLocalPartsResolver, SLOT_MS } from "@/lib/calendar";
import type { DB } from "@/server/db";
import { availabilityOverride, availabilityRule } from "@/server/db/schema";

/** Effective availability per user for a sorted list of slot instants. */
export async function loadAvailability(
  db: DB,
  userIds: string[],
  instants: number[],
): Promise<Map<string, ResolvedSlots>> {
  const result = new Map<string, ResolvedSlots>();
  if (userIds.length === 0 || instants.length === 0) return result;
  const [rules, overrides] = await Promise.all([
    db.select().from(availabilityRule).where(inArray(availabilityRule.userId, userIds)),
    db
      .select()
      .from(availabilityOverride)
      .where(
        and(
          inArray(availabilityOverride.userId, userIds),
          gte(availabilityOverride.slotStart, instants[0]),
          lt(availabilityOverride.slotStart, instants[instants.length - 1] + SLOT_MS),
        ),
      ),
  ]);
  const localParts = createLocalPartsResolver();
  for (const userId of userIds) {
    const own = new Map<number, AvailabilityState>();
    for (const o of overrides) if (o.userId === userId) own.set(o.slotStart, o.state);
    result.set(
      userId,
      resolveAvailability(
        instants,
        rules.filter((r) => r.userId === userId),
        own,
        localParts,
      ),
    );
  }
  return result;
}

/** 30-minute instants covering [start, end). */
export function instantsBetween(start: number, end: number): number[] {
  const first = Math.floor(start / SLOT_MS) * SLOT_MS;
  const out: number[] = [];
  for (let t = first; t < end; t += SLOT_MS) out.push(t);
  return out;
}
