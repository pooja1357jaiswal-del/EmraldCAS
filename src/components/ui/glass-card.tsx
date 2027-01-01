import * as React from "react";
import { cn } from "cn";

type GlassCardProps = React.ComponentProps<"div"> & {
  level?: "subtle" | "standard" | "elevated";
};

export function GlassCard({
  level = "standard",
  className,
  ...props
}: GlassCardProps) {
  return (
    <div
      data-glass-level={level}
      className={cn("glass-surface", className)}
      {...props}
    />
  );
}
