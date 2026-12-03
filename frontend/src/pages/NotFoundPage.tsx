import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">Page Not Found</h1>
        <p className="page-description">
          The requested route does not exist in this SatGuard workspace.
        </p>
      </header>

      <section className="card">
        <div>
          <Link to="/" className="btn">
            Return to Overview
          </Link>
        </div>
      </section>
    </>
  );
}
