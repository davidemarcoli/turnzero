"use client";

import { useMemo } from "react";
import { listTimeZones } from "@/lib/time";
import { NativeSelect } from "./native-select";

export function TimezoneSelect(props: Omit<React.ComponentProps<typeof NativeSelect>, "children">) {
  const zones = useMemo(() => listTimeZones(), []);
  return (
    <NativeSelect {...props}>
      {zones.map((z) => (
        <option key={z} value={z}>
          {z.replaceAll("_", " ")}
        </option>
      ))}
    </NativeSelect>
  );
}
