"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/config/app";
import { useTRPC } from "@/lib/trpc/client";

export function AcceptInvite(props: {
  token: string;
  groupId: string;
  groupName: string;
  state: "valid" | "expired" | "revoked" | "exhausted";
  alreadyMember: boolean;
}) {
  const t = useTranslations("invite");
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const accept = useMutation(
    trpc.group.acceptInvite.mutationOptions({
      onSuccess: async ({ groupId }) => {
        toast.success(t("joined", { group: props.groupName }));
        await queryClient.invalidateQueries(trpc.group.list.queryFilter());
        router.push(`/g/${groupId}`);
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  return (
    <div className="space-y-6">
      <UsersIcon className="mx-auto size-10 text-muted-foreground" />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("body", { group: props.groupName, app: APP_NAME })}</p>
      </div>
      {props.alreadyMember ? (
        <>
          <p className="text-sm text-muted-foreground">{t("alreadyMember")}</p>
          <Button size="lg" nativeButton={false}
                  render={<Link href={`/g/${props.groupId}`} />}>
            {t("open")}
          </Button>
        </>
      ) : props.state !== "valid" ? (
        <p className="text-sm text-destructive">{t(props.state)}</p>
      ) : (
        <Button
          size="lg"
          className="h-11 w-full"
          onClick={() => accept.mutate({ token: props.token })}
          disabled={accept.isPending}
          data-testid="accept-invite"
        >
          {accept.isPending && <Loader2Icon className="animate-spin" />}
          {t("join")}
        </Button>
      )}
    </div>
  );
}
