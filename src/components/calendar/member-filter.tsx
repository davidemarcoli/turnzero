"use client";

import { UsersIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { initials } from "@/components/app/user-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { RangeMember } from "./types";

export function MemberFilter({
  members,
  selected,
  onChange,
}: {
  members: RangeMember[];
  /** null = all active members */
  selected: Set<string> | null;
  onChange: (s: Set<string> | null) => void;
}) {
  const t = useTranslations("calendar");
  const active = members.filter((m) => m.active);
  const count = selected ? active.filter((m) => selected.has(m.userId)).length : active.length;
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected ?? active.map((m) => m.userId));
    if (on) next.add(id);
    else next.delete(id);
    onChange(next.size === active.length ? null : next);
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className="h-11 sm:h-8" data-testid="member-filter" />}>
        <UsersIcon />
        <span className="max-sm:sr-only">
          {selected ? t("membersSelected", { count, total: active.length }) : t("allMembers")}
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">{t("members")}</span>
          {selected && (
            <Button variant="link" size="xs" onClick={() => onChange(null)}>
              {t("allMembers")}
            </Button>
          )}
        </div>
        <ul className="space-y-1">
          {active.map((m) => (
            <li key={m.userId}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 hover:bg-muted">
                <Checkbox
                  checked={!selected || selected.has(m.userId)}
                  onCheckedChange={(v) => toggle(m.userId, Boolean(v))}
                />
                <Avatar className="size-6">
                  {m.image && <AvatarImage src={m.image} alt="" />}
                  <AvatarFallback className="text-[10px]">{initials(m.name)}</AvatarFallback>
                </Avatar>
                <span className="truncate text-sm">{m.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
