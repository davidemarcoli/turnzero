"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/app/native-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { weekdayBit, type RuleState } from "@/lib/availability";
import { isoWeek, startOfWeek, todayIn } from "@/lib/calendar";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { BrushSwatch } from "./paint-toolbar";
import { useCalendarFormat } from "./use-format";

type RuleForm = {
  weekdays: number;
  startMin: number;
  endMin: number;
  state: RuleState;
  validFrom: string;
  validUntil: string;
  paused: boolean;
  intervalWeeks: number;
  /** Any date in the first week (only used when intervalWeeks > 1). */
  anchorDate: string;
};

const emptyForm = (timezone: string): RuleForm => ({
  weekdays: weekdayBit(5),
  startMin: 18 * 60,
  endMin: 23 * 60,
  state: "YES",
  validFrom: "",
  validUntil: "",
  paused: false,
  intervalWeeks: 1,
  anchorDate: todayIn(timezone),
});
const HALF_HOURS = Array.from({ length: 49 }, (_, i) => i * 30);
// 2024-01-01 was a Monday – used to get localized weekday names.
const weekdayDate = (dow: number) => `2024-01-0${dow}`;

export function RulesDialog({
  open,
  onOpenChange,
  timezone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  timezone: string;
}) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const rules = useQuery({ ...trpc.availability.listRules.queryOptions(), enabled: open });
  const [editing, setEditing] = useState<{ id: string | null; form: RuleForm } | null>(null);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries(trpc.availability.listRules.queryFilter()),
      queryClient.invalidateQueries(trpc.availability.range.pathFilter()),
    ]);
  };
  const onError = () => toast.error(t("common.error"));
  const create = useMutation(trpc.availability.createRule.mutationOptions({ onSuccess: refresh, onError }));
  const update = useMutation(trpc.availability.updateRule.mutationOptions({ onSuccess: refresh, onError }));
  const pause = useMutation(trpc.availability.setRulePaused.mutationOptions({ onSuccess: refresh, onError }));
  const remove = useMutation(
    trpc.availability.deleteRule.mutationOptions({
      onSuccess: async () => {
        toast.success(t("rules.deleted"));
        await refresh();
      },
      onError,
    }),
  );

  const save = async () => {
    if (!editing) return;
    const f = editing.form;
    const data = {
      timezone,
      weekdays: f.weekdays,
      startMin: f.startMin,
      endMin: f.endMin,
      state: f.state,
      validFrom: f.validFrom || null,
      validUntil: f.validUntil || null,
      paused: f.paused,
      intervalWeeks: f.intervalWeeks,
      anchorDate: f.intervalWeeks > 1 ? f.anchorDate : null,
    };
    if (editing.id) await update.mutateAsync({ id: editing.id, data });
    else await create.mutateAsync(data);
    toast.success(t("rules.saved"));
    setEditing(null);
  };

  const weekdayLabel = (mask: number) =>
    [1, 2, 3, 4, 5, 6, 7]
      .filter((d) => mask & weekdayBit(d))
      .map((d) => fmt.date(weekdayDate(d), { weekday: "short" }))
      .join(", ");

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setEditing(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" data-testid="rules-dialog">
        <DialogHeader>
          <DialogTitle>{t("rules.title")}</DialogTitle>
          <DialogDescription>{t("rules.description")}</DialogDescription>
        </DialogHeader>

        {editing ? (
          <RuleEditor
            form={editing.form}
            onChange={(form) => setEditing({ ...editing, form })}
            onCancel={() => setEditing(null)}
            onSave={() => void save()}
            saving={create.isPending || update.isPending}
            timezone={timezone}
          />
        ) : (
          <div className="space-y-3">
            {rules.isPending ? (
              <div className="space-y-2">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : rules.data?.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                {t("rules.empty")}
              </p>
            ) : (
              <ul className="divide-y rounded-lg border" data-testid="rule-list">
                {rules.data?.map((r) => (
                  <li key={r.id} className={cn("flex items-center gap-3 px-3 py-2.5", r.paused && "opacity-60")}>
                    <BrushSwatch brush={r.state} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {weekdayLabel(r.weekdays)} · {fmt.time(r.startMin)}–{fmt.time(r.endMin)}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {t(`states.${r.state}`)}
                        {r.intervalWeeks > 1 &&
                          r.anchorDate &&
                          ` · ${t("rules.summaryInterval", { count: r.intervalWeeks, week: isoWeek(r.anchorDate) })}`}
                        {(r.validFrom || r.validUntil) &&
                          ` · ${r.validFrom ? fmt.date(r.validFrom, { dateStyle: "medium" }) : "…"} – ${
                            r.validUntil ? fmt.date(r.validUntil, { dateStyle: "medium" }) : "…"
                          }`}
                      </div>
                    </div>
                    <Switch
                      checked={!r.paused}
                      aria-label={r.paused ? t("rules.paused") : t("rules.active")}
                      onCheckedChange={(on) => pause.mutate({ id: r.id, paused: !on })}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("rules.edit")}
                      onClick={() =>
                        setEditing({
                          id: r.id,
                          form: {
                            weekdays: r.weekdays,
                            startMin: r.startMin,
                            endMin: r.endMin,
                            state: r.state,
                            validFrom: r.validFrom ?? "",
                            validUntil: r.validUntil ?? "",
                            paused: r.paused,
                            intervalWeeks: r.intervalWeeks,
                            anchorDate: r.anchorDate ?? todayIn(timezone),
                          },
                        })
                      }
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("common.delete")}
                      onClick={() => remove.mutate({ id: r.id })}
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {(rules.data?.length ?? 0) > 1 && (
              <p className="text-xs text-muted-foreground">{t("rules.priorityHint")}</p>
            )}
            <Button onClick={() => setEditing({ id: null, form: emptyForm(timezone) })} data-testid="add-rule">
              <PlusIcon />
              {t("rules.add")}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RuleEditor({
  form,
  onChange,
  onCancel,
  onSave,
  saving,
  timezone,
}: {
  form: RuleForm;
  onChange: (f: RuleForm) => void;
  onCancel: () => void;
  onSave: () => void;
  saving: boolean;
  timezone: string;
}) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const set = <K extends keyof RuleForm>(k: K, v: RuleForm[K]) => onChange({ ...form, [k]: v });
  const valid =
    form.weekdays > 0 &&
    form.startMin < form.endMin &&
    (!form.validFrom || !form.validUntil || form.validFrom <= form.validUntil);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave();
      }}
      data-testid="rule-editor"
    >
      <div className="space-y-2">
        <Label>{t("rules.weekdays")}</Label>
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const on = (form.weekdays & weekdayBit(d)) !== 0;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                data-testid={`weekday-${d}`}
                onClick={() => set("weekdays", form.weekdays ^ weekdayBit(d))}
                className={cn(
                  "h-11 min-w-0 rounded-md border text-sm transition-colors sm:h-10",
                  on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                )}
              >
                {fmt.date(weekdayDate(d), { weekday: "short" })}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="rule-repeat">{t("rules.repeat")}</Label>
          <NativeSelect
            id="rule-repeat"
            value={form.intervalWeeks}
            onChange={(e) => set("intervalWeeks", Number(e.target.value))}
            data-testid="rule-repeat"
          >
            {[1, 2, 3, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                {t("rules.everyNWeeks", { count: n })}
              </option>
            ))}
          </NativeSelect>
        </div>
        {form.intervalWeeks > 1 && (
          <div className="space-y-2">
            <Label htmlFor="rule-anchor">{t("rules.firstWeek")}</Label>
            <Input
              id="rule-anchor"
              type="date"
              required
              value={form.anchorDate}
              onChange={(e) => e.target.value && set("anchorDate", e.target.value)}
              data-testid="rule-anchor"
            />
          </div>
        )}
        {form.intervalWeeks > 1 && form.anchorDate && (
          <p className="col-span-2 text-xs text-muted-foreground" data-testid="rule-anchor-hint">
            {t("rules.firstWeekHint", {
              date: fmt.date(startOfWeek(form.anchorDate), { day: "numeric", month: "long" }),
              week: isoWeek(form.anchorDate),
              count: form.intervalWeeks,
            })}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="rule-from">{t("rules.from")}</Label>
          <NativeSelect id="rule-from" value={form.startMin} onChange={(e) => set("startMin", Number(e.target.value))}>
            {HALF_HOURS.slice(0, -1).map((m) => (
              <option key={m} value={m}>
                {fmt.time(m)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="rule-to">{t("rules.to")}</Label>
          <NativeSelect id="rule-to" value={form.endMin} onChange={(e) => set("endMin", Number(e.target.value))}>
            {HALF_HOURS.slice(1).map((m) => (
              <option key={m} value={m} disabled={m <= form.startMin}>
                {m === 1440 ? "24:00" : fmt.time(m)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-2">
        <Label>{t("rules.state")}</Label>
        <div className="grid grid-cols-3 gap-1" role="radiogroup">
          {(["YES", "MAYBE", "NO"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={form.state === s}
              data-testid={`rule-state-${s}`}
              onClick={() => set("state", s)}
              className={cn(
                "flex h-11 min-w-0 items-center justify-center gap-2 rounded-md border px-2 text-sm transition-colors hover:bg-muted sm:h-10",
                form.state === s && "border-foreground/40 bg-muted font-medium",
              )}
            >
              <BrushSwatch brush={s} />
              <span className="truncate sm:hidden">{t(`statesShort.${s}`)}</span>
              <span className="max-sm:hidden">{t(`states.${s}`)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="rule-valid-from">
            {t("rules.validFrom")} <span className="text-muted-foreground">({t("common.optional")})</span>
          </Label>
          <Input id="rule-valid-from" type="date" value={form.validFrom} onChange={(e) => set("validFrom", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="rule-valid-until">
            {t("rules.validUntil")} <span className="text-muted-foreground">({t("common.optional")})</span>
          </Label>
          <Input id="rule-valid-until" type="date" value={form.validUntil} onChange={(e) => set("validUntil", e.target.value)} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={form.paused} onCheckedChange={(v) => set("paused", v)} />
        {t("rules.paused")}
      </label>
      <p className="text-xs text-muted-foreground">{t("rules.timezone", { tz: timezone })}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={!valid || saving} data-testid="save-rule">
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
