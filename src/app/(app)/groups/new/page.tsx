import { getTranslations } from "next-intl/server";
import { env } from "@/env";
import { NewGroupForm } from "./new-group-form";

export async function generateMetadata() {
  return { title: (await getTranslations("groupNew"))("title") };
}

export default async function NewGroupPage() {
  const t = await getTranslations("groupNew");
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
      <NewGroupForm defaultTimezone={env.DEFAULT_TIMEZONE} />
    </div>
  );
}
