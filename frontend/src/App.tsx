import { Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { useHealthStatus } from "./hooks/useHealthStatus";
import { LandingPage } from "./pages/LandingPage";
import { DemoPage } from "./pages/DemoPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RunsPage } from "./pages/RunsPage";
import { TelemetryPage } from "./pages/TelemetryPage";

export function App() {
  const health = useHealthStatus();

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/demo" element={<DemoPage />} />
      <Route path="/overview" element={<OverviewPage health={health} />} />
      <Route path="/runs" element={<RunsPage health={health} />} />
      <Route path="/telemetry" element={<TelemetryPage health={health} />} />
      <Route
        path="*"
        element={
          <AppShell health={health}>
            <NotFoundPage />
          </AppShell>
        }
      />
    </Routes>
  );
}

export default App;
