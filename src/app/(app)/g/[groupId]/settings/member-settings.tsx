"use client";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { MoreHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { initials } from "@/components/app/user-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { useTRPC } from "@/lib/trpc/client";
import { Section } from "./section";

export function MemberSettings({ groupId }: { groupId: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const isAdmin = group.myRole !== "MEMBER";
  const isOwner = group.myRole === "OWNER";
  const [removing, setRemoving] = useState<{ userId: string; name: string } | null>(null);

  const opts = {
    onSuccess: () => queryClient.invalidateQueries(trpc.group.pathFilter()),
    onError: () => toast.error(t("common.error")),
  };
  const setRole = useMutation(trpc.group.setMemberRole.mutationOptions(opts));
  const setActive = useMutation(trpc.group.setMemberActive.mutationOptions(opts));
  const remove = useMutation(trpc.group.removeMember.mutationOptions(opts));

  return (
    <Section title={t("settings.members")}>
      <ul className="divide-y rounded-xl border" data-testid="member-list">
        {group.members.map((m) => {
          const canManage = isAdmin && m.role !== "OWNER" && (isOwner || m.role === "MEMBER");
          return (
            <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
              <Avatar className="size-8">
                {m.image && <AvatarImage src={m.image} alt="" />}
                <AvatarFallback>{initials(m.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{m.name}</div>
              </div>
              <Badge variant={m.role === "MEMBER" ? "outline" : "secondary"}>{t(`roles.${m.role}`)}</Badge>
              {isAdmin && (
                <label className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
                  {t("settings.memberActive")}
                  <Switch
                    checked={m.active}
                    onCheckedChange={(active) => setActive.mutate({ groupId, userId: m.userId, active })}
                  />
                </label>
              )}
              {canManage && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="ghost" size="icon" aria-label="Actions" className="size-9" />}
                  >
                    <MoreHorizontalIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {m.role === "MEMBER" ? (
                      <DropdownMenuItem
                        onClick={() => setRole.mutate({ groupId, userId: m.userId, role: "ADMIN" })}
                      >
                        {t("settings.makeAdmin")}
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        onClick={() => setRole.mutate({ groupId, userId: m.userId, role: "MEMBER" })}
                      >
                        {t("settings.makeMember")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className="sm:hidden"
                      onClick={() => setActive.mutate({ groupId, userId: m.userId, active: !m.active })}
                    >
                      {t("settings.memberActive")}: {m.active ? "✓" : "–"}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setRemoving({ userId: m.userId, name: m.name })}
                    >
                      {t("settings.remove")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("settings.removeConfirm", { name: removing?.name ?? "" })}
        confirmLabel={t("settings.remove")}
        onConfirm={() => removing && remove.mutate({ groupId, userId: removing.userId })}
      />
    </Section>
  );
}
