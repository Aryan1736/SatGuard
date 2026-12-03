import { Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { useHealthStatus } from "./hooks/useHealthStatus";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RunsPage } from "./pages/RunsPage";
import { TelemetryPage } from "./pages/TelemetryPage";

export function App() {
  const health = useHealthStatus();

  return (
    <AppShell health={health}>
      <Routes>
        <Route path="/" element={<OverviewPage health={health} />} />
        <Route path="/runs" element={<RunsPage health={health} />} />
        <Route path="/telemetry" element={<TelemetryPage health={health} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}

export default App;
