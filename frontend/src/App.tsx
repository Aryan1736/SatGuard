import { Route, Routes } from "react-router-dom";
import { StarfieldCanvas } from "./components/landing/StarfieldCanvas";
import { AppShell } from "./components/layout/AppShell";
import { ScrollToTop } from "./components/layout/ScrollToTop";
import { useHealthStatus } from "./hooks/useHealthStatus";
import { DemoPage } from "./pages/DemoPage";
import { LandingPage } from "./pages/LandingPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ResearchPage } from "./pages/ResearchPage";
import { RunsPage } from "./pages/RunsPage";
import { TelemetryPage } from "./pages/TelemetryPage";

export function App() {
  const health = useHealthStatus();

  return (
    <>
      <ScrollToTop />
      <StarfieldCanvas />
      <Routes>
      <Route
        path="/"
        element={
          <AppShell variant="landing" health={health}>
            <LandingPage />
          </AppShell>
        }
      />
      <Route
        path="/demo"
        element={
          <AppShell health={health}>
            <DemoPage />
          </AppShell>
        }
      />
      <Route
        path="/overview"
        element={
          <AppShell health={health}>
            <OverviewPage health={health} />
          </AppShell>
        }
      />
      <Route
        path="/runs"
        element={
          <AppShell health={health}>
            <RunsPage health={health} />
          </AppShell>
        }
      />
      <Route
        path="/research"
        element={
          <AppShell health={health}>
            <ResearchPage health={health} />
          </AppShell>
        }
      />
      <Route
        path="/telemetry"
        element={
          <AppShell health={health}>
            <TelemetryPage health={health} />
          </AppShell>
        }
      />
      <Route
        path="*"
        element={
          <AppShell health={health}>
            <NotFoundPage />
          </AppShell>
        }
      />
      </Routes>
    </>
  );
}

export default App;
