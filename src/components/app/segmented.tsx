"use client";

import { cn } from "@/lib/utils";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; testId?: string }[];
  className?: string;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-lg bg-muted p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          data-testid={o.testId}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:text-foreground sm:h-7",
            value === o.value && "bg-background text-foreground shadow-xs",
          )}
        >
          {o.icon && <o.icon className="size-4" />}
          <span className={cn(o.icon && "max-md:sr-only")}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
