"use client";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@/lib/trpc/client";
import { Section } from "./section";

export function DangerZone({ groupId }: { groupId: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const [open, setOpen] = useState(false);
  const isOwner = group.myRole === "OWNER";

  const done = {
    onSuccess: async () => {
      await queryClient.invalidateQueries(trpc.group.list.queryFilter());
      router.push("/");
    },
    onError: () => toast.error(t("common.error")),
  };
  const leave = useMutation(trpc.group.leave.mutationOptions(done));
  const del = useMutation(trpc.group.delete.mutationOptions(done));

  return (
    <Section title={t("settings.dangerZone")}>
      <div className="flex items-center justify-between gap-4 rounded-xl border border-destructive/30 p-4">
        <p className="text-sm text-muted-foreground">
          {isOwner ? t("settings.deleteConfirm") : t("settings.leaveConfirm")}
        </p>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          {isOwner ? t("settings.deleteGroup") : t("settings.leave")}
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={isOwner ? t("settings.deleteGroup") : t("settings.leave")}
        description={isOwner ? t("settings.deleteConfirm") : t("settings.leaveConfirm")}
        confirmLabel={isOwner ? t("common.delete") : t("settings.leave")}
        onConfirm={() => (isOwner ? del.mutate({ groupId }) : leave.mutate({ groupId }))}
      />
    </Section>
  );
}
