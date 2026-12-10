import type { ReactNode } from "react";
import { Button } from "./Button";

export type StateNoticeTone = "neutral" | "warn" | "error" | "ok";

export interface StateNoticeProps {
  tone?: StateNoticeTone;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
}

export function StateNotice({
  tone = "neutral",
  title,
  message,
  actionLabel,
  onAction,
  children,
}: StateNoticeProps) {
  const toneClass = tone === "neutral" ? "" : `alert--${tone}`;
  const classes = ["alert", toneClass].filter(Boolean).join(" ");

  return (
    <div
      className={classes}
      role={tone === "error" || tone === "warn" ? "alert" : "status"}
    >
      <div className="alert-title">{title}</div>
      {message ? <p className="alert-body">{message}</p> : null}
      {children}
      {actionLabel && onAction ? (
        <div>
          <Button size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
