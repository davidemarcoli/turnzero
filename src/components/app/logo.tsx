import { APP_NAME } from "@/config/app";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" aria-hidden className="size-6">
        <rect x="2" y="2" width="20" height="20" rx="6" className="fill-emerald-500" />
        <circle cx="8.5" cy="8.5" r="1.8" className="fill-white" />
        <circle cx="15.5" cy="15.5" r="1.8" className="fill-white" />
        <circle cx="15.5" cy="8.5" r="1.8" className="fill-white/50" />
        <circle cx="8.5" cy="15.5" r="1.8" className="fill-white/50" />
      </svg>
      <span>{APP_NAME}</span>
    </span>
  );
}
