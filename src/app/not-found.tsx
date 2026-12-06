import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">{t("notFound")}</h1>
      <p className="text-muted-foreground">{t("notFoundBody")}</p>
      <Button className="mt-2" nativeButton={false}
                  render={<Link href="/" />}>
        {t("home")}
      </Button>
    </div>
  );
}
