import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Lightweight styled native <select> – best UX on mobile and for long lists (time zones). */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select
        className="h-10 w-full appearance-none rounded-lg border border-input bg-transparent pr-8 pl-2.5 text-base outline-none sm:h-9 sm:text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"
        {...props}
      />
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
