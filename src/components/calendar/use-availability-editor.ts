"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CODE_STATE, STATE_CODE, type AvailabilityState } from "@/lib/availability";
import { useTRPC } from "@/lib/trpc/client";
import type { Brush, RangeData } from "./types";

type Entry = { slotStart: number; state: AvailabilityState | "RESET" };
type SlotSnapshot = { instant: number; state: string; source: string };
export type SaveStatus = "idle" | "saving" | "saved" | "error";

const FLUSH_DELAY = 400;
const MAX_UNDO = 30;

/**
 * Optimistic painting: strokes update every cached range immediately, are merged into a
 * pending batch and persisted after a short idle delay. Undo restores exact previous values.
 */
export function useAvailabilityEditor(userId: string, saveErrorMessage: string) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const pending = useRef(new Map<number, Entry["state"]>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoStack = useRef<SlotSnapshot[][]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [status, setStatus] = useState<SaveStatus>("idle");

  const rangeKey = trpc.availability.range.pathKey();

  /** Write my state/source codes into all cached ranges. */
  const patchCache = useCallback(
    (changes: Map<number, { state: string; source: string }>) => {
      queryClient.setQueriesData<RangeData>({ queryKey: rangeKey }, (old) => {
        if (!old) return old;
        const idx = new Map(old.instants.map((t, i) => [t, i]));
        return {
          ...old,
          members: old.members.map((m) => {
            if (m.userId !== userId) return m;
            const states = m.states.split("");
            const sources = (m.sources ?? "-".repeat(states.length)).split("");
            let touched = false;
            for (const [instant, c] of changes) {
              const i = idx.get(instant);
              if (i == null) continue;
              states[i] = c.state;
              sources[i] = c.source;
              touched = true;
            }
            return touched ? { ...m, states: states.join(""), sources: sources.join("") } : m;
          }),
        };
      });
    },
    [queryClient, rangeKey, userId],
  );

  const mutation = useMutation(trpc.availability.setOverrides.mutationOptions());
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current.size === 0) return;
    const entries: Entry[] = [...pending.current].map(([slotStart, state]) => ({ slotStart, state }));
    pending.current.clear();
    setStatus("saving");
    try {
      await mutation.mutateAsync({ entries });
      if (pending.current.size === 0) {
        setStatus("saved");
        // Re-sync (RESET needs the server to re-evaluate rules).
        await queryClient.invalidateQueries({ queryKey: rangeKey });
      }
    } catch {
      setStatus("error");
      toast.error(saveErrorMessage, { id: "availability-save-error" });
      // Put entries back (unless overwritten meanwhile) and retry later.
      for (const e of entries) if (!pending.current.has(e.slotStart)) pending.current.set(e.slotStart, e.state);
      timer.current = setTimeout(() => void flushRef.current(), 3000);
    }
  }, [mutation, queryClient, rangeKey, saveErrorMessage]);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), FLUSH_DELAY);
    setStatus("saving");
  }, [flush]);

  /** Apply a stroke. `slots` holds instants plus their current codes (for undo). */
  const applyStroke = useCallback(
    (slots: SlotSnapshot[], brush: Brush) => {
      const relevant = slots.filter((s) =>
        brush === "RESET" ? s.source === "o" : !(s.source === "o" && s.state === STATE_CODE[brush]),
      );
      if (relevant.length === 0) return;
      void queryClient.cancelQueries({ queryKey: rangeKey });
      undoStack.current.push(relevant);
      if (undoStack.current.length > MAX_UNDO) undoStack.current.shift();
      setCanUndo(true);

      const changes = new Map<number, { state: string; source: string }>();
      for (const s of relevant) {
        pending.current.set(s.instant, brush);
        changes.set(
          s.instant,
          brush === "RESET" ? { state: "-", source: "-" } : { state: STATE_CODE[brush], source: "o" },
        );
      }
      patchCache(changes);
      schedule();
    },
    [patchCache, queryClient, rangeKey, schedule],
  );

  const undo = useCallback(() => {
    const last = undoStack.current.pop();
    setCanUndo(undoStack.current.length > 0);
    if (!last) return;
    const changes = new Map<number, { state: string; source: string }>();
    for (const s of last) {
      pending.current.set(s.instant, s.source === "o" ? CODE_STATE[s.state] : "RESET");
      changes.set(s.instant, { state: s.state, source: s.source });
    }
    patchCache(changes);
    schedule();
  }, [patchCache, schedule]);

  // Persist on unmount / page hide.
  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  return { applyStroke, undo, canUndo, status };
}
