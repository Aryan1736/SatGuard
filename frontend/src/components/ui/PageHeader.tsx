import type { ReactNode } from "react";

export interface PageHeaderProps {
  kicker?: string;
  title: string;
  description?: string;
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({
  kicker,
  title,
  description,
  meta,
  actions,
}: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className="page-header-row">
        <div>
          {kicker ? <p className="page-kicker">{kicker}</p> : null}
          <h1 className="page-title">{title}</h1>
          {description ? (
            <p className="page-description">{description}</p>
          ) : null}
        </div>
        {meta || actions ? (
          <div className="page-header-actions">
            {meta}
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
