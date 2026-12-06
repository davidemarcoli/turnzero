import { getTranslations } from "next-intl/server";
import { serverCaller } from "@/lib/trpc/server";
import { AcceptInvite } from "./accept-invite";

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const caller = await serverCaller();
  const preview = await caller.group.previewInvite({ token });
  const t = await getTranslations("invite");

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16 text-center">
      {preview.state === "invalid" ? (
        <p className="text-muted-foreground">{t("invalid")}</p>
      ) : (
        <AcceptInvite
          token={token}
          groupId={preview.groupId}
          groupName={preview.groupName}
          state={preview.state}
          alreadyMember={preview.alreadyMember}
        />
      )}
    </div>
  );
}
