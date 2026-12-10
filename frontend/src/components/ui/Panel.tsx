import type { ReactNode } from "react";

export interface PanelProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  elevated?: boolean;
  className?: string;
  ariaLabelledBy?: string;
  children: ReactNode;
}

export function Panel({
  title,
  subtitle,
  actions,
  elevated = false,
  className,
  ariaLabelledBy,
  children,
}: PanelProps) {
  const classes = ["card", elevated ? "card--elevated" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={classes} aria-labelledby={ariaLabelledBy}>
      {title || subtitle || actions ? (
        <div className="card-header">
          <div>
            {title ? (
              <h2 id={ariaLabelledBy} className="card-title">
                {title}
              </h2>
            ) : null}
            {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}
