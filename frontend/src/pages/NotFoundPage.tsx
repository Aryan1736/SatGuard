import { LinkButton, PageHeader, Panel } from "../components/ui";

export function NotFoundPage() {
  return (
    <>
      <PageHeader
        kicker="404 · ROUTE NOT FOUND"
        title="Page Not Found"
        description="The requested route does not exist in this SatGuard workspace."
      />

      <Panel
        title="Navigation Recovery"
        subtitle="Return to an active workspace route or the landing overview."
      >
        <div className="ov-quick-actions">
          <LinkButton to="/overview" variant="primary">
            Return to Mission Overview
          </LinkButton>
          <LinkButton to="/">Return to Home</LinkButton>
        </div>
      </Panel>
    </>
  );
}
