import type { ReactNode } from "react";

export type StatusTone =
  | "neutral"
  | "ok"
  | "warn"
  | "anomaly"
  | "error"
  | "ground-truth";

export interface StatusBadgeProps {
  tone?: StatusTone;
  dot?: boolean;
  live?: boolean;
  className?: string;
  children: ReactNode;
}

export function StatusBadge({
  tone = "neutral",
  dot = false,
  live = false,
  className,
  children,
}: StatusBadgeProps) {
  const toneClass = tone === "neutral" ? "" : `status-pill--${tone}`;
  const classes = ["status-pill", toneClass, className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} aria-live={live ? "polite" : undefined}>
      {dot ? <span className="status-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
