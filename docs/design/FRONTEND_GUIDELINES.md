# SatGuard 2.0 — Frontend Guidelines

## 1. Design direction

Retain SatGuard's existing deep-space identity and evolve it into a polished, restrained mission-control experience.

- Near-black foundations (`#050506` canvas, `#0B0B0E` / `#121217` surfaces) with crisp `1px` hairline borders.
- Warm aerospace orange-red (`#F25C38`) primary accent for CTAs, section kickers, active navigation indicators, and model-detected anomaly intervals (do not introduce a competing cyan/blue design system).
- Clear semantic colors for normal (`#3FB950`), warning/threshold (`#F59E0B`), anomaly (`#F25C38`), error (`#EF4444`), and benchmark ground-truth reference tracks (`#38BDF8`).
- Strong typography hierarchy and generous chart space.
- Subtle spatial/spacecraft visual details; decorative visuals must not compete with the task.

Do not copy a reference interface blindly. Reuse the current brand assets and inspect `DESIGN.md` before changing the visual system.

## 2. Information hierarchy

- One primary action per screen or workflow step.
- Put the most important conclusion before secondary metrics.
- Prefer one useful chart over many tiny charts.
- Avoid wrapping every datum in a card.
- Keep technical metadata out of the default beginner view.
- Use progressive disclosure for model settings, thresholds, raw JSON, and diagnostic details.
- Avoid duplicate navigation, repeated headings, and redundant status badges.

## 3. Language and terminology

Use plain language by default. Examples:

| Technical term | Beginner-facing explanation |
|---|---|
| Telemetry | Measurements sent by spacecraft systems |
| Anomaly | A pattern that looks unusual compared with learned/expected behavior |
| Anomaly score | A measure of how unusual the pattern appears to the model |
| Threshold | The score level used to flag unusual behavior |
| Channel | One sensor or measurement stream |
| Ground truth | Reference labels supplied with the dataset |
| Reconstruction error | How different the model's reconstruction is from the observed data |

Technical terms may appear in Research Mode or in an expandable explanation. Do not oversimplify a term in a way that changes its meaning.

Never label an anomaly score as a failure probability. Never say that a channel contribution proves root cause.

## 4. Visual semantics

Use consistent meanings across the application:

- Normal / within expected behavior.
- Attention / unusual score or review suggested.
- Anomaly detected / model threshold crossed.
- Ground-truth label / benchmark reference interval.
- Unavailable / data or artifact not present.

Do not rely on color alone; pair color with text, iconography, or line style. Detected intervals and ground-truth intervals must have distinguishable encodings.

## 5. Component and code organization

- Inspect current components before creating replacements.
- Prefer small components with one clear responsibility.
- Keep API calls and response parsing in the existing API client layer.
- Keep page-level orchestration separate from chart rendering, upload controls, tables, and investigation detail panels.
- Extract reusable hooks only when they encapsulate real shared behavior.
- Avoid creating abstractions for one-off markup without a clear reuse or complexity benefit.
- Keep chart data transformations testable and outside large JSX render blocks.
- Preserve TypeScript types from the API contract; avoid `any` and duplicate response interfaces.
- Avoid unnecessary state duplication and derived state that can be computed.
- Keep existing React Router conventions unless a documented reason supports changing them.

## 6. Responsive and accessible behavior

At minimum, verify representative desktop, tablet, and mobile widths.

- Navigation must remain usable on narrow screens.
- Tables need a deliberate responsive strategy (scroll, compact columns, or alternate layout).
- Charts must remain readable and not overflow their containers.
- Controls need labels and keyboard operation.
- Focus states must be visible.
- Text and status colors must maintain adequate contrast.
- Do not communicate critical state through color alone.
- Respect reduced-motion preferences for nonessential animation.

## 7. Motion and visual effects

SatGuard may use the existing Three.js spacecraft/space background on the landing page. Keep it lightweight and purposeful.

- Do not add heavy animation to operational data views.
- Do not let decorative effects delay the primary action or obscure charts.
- Provide graceful fallbacks if WebGL is unavailable.
- Respect reduced-motion preferences.

## 8. Testing expectations

For frontend changes, run applicable:

- `npm test`
- `npm run typecheck`
- `npm run build`

Add or update component/workflow tests. Perform browser QA for layout and interaction changes at representative viewport sizes. Record any command that could not be run and why; do not claim it passed.

## 9. Unified shell, design tokens, and UI primitives (Phase 3)

- **Shared Shell (`frontend/src/components/layout/AppShell.tsx`):**
  - `variant="landing"` wraps `/` with `LandingNavbar` (rectangular `DESIGN.md` nav tiles), full-bleed editorial sections, and `SiteFooter`.
  - `variant="workspace"` wraps `/demo`, `/overview`, `/runs`, `/telemetry`, `/research`, and `*` (`NotFoundPage`) with a `56px` sticky header (brand, API status badge, Refresh action, mobile/tablet drawer toggle), a `236px` left sidebar (desktop) / slide-out drawer (`< 1024px`), and `SiteFooter`. `StarfieldCanvas` is retired from operational workspace pages.
- **Navigation Architecture:**
  - **Primary:** `Home` (`/`), `Mission Overview` (`/overview`), `Analyze Telemetry` (`/telemetry`), `Experiment Runs` (`/runs`), `Research & Models` (`/research`).
  - **Secondary:** `Demo Mode` (`/demo`), `How SatGuard Works` (`/#telemetry-primer`).
- **Consolidated Tokens (`frontend/src/styles/tokens.css`, `global.css`):** Canonical CSS custom properties aligned with `DESIGN.md` (`--bg-canvas`, `--bg-surface`, `--bg-surface-elevated`, `--border-*`, `--text-*`, `--accent-primary: #f25c38`, semantic status and chart tokens, spacing, radii, typography, and `prefers-reduced-motion` rules), with `--sg-*` aliases mapped to canonical tokens.
- **Reusable UI Primitives (`frontend/src/components/ui/`):** `Button` / `LinkButton`, `PageHeader`, `Panel`, `StatusBadge`, and `StateNotice`.

## 10. Analyze Telemetry workflow decomposition (Phase 4)

- **Hooks (`frontend/src/hooks/`):**
  - `useDatasetChannels.ts`: fetches `GET /datasets/smap-msl/channels` with `includedOnly`, `AbortController` cleanup, and manual retry.
  - `useTelemetryUpload.ts`: validates `.npy`/`.csv` extension, non-empty size, and `10 MiB` cap client-side before calling `POST /telemetry/upload`.
  - `useTelemetryScoring.ts`: orchestrates `POST /score`, `POST /stream/replay`, and `POST /investigate` with generation refs, `AbortController`s, user cancellation, and stale-response protection.
- **Workflow Components (`frontend/src/components/telemetry/`):**
  - `DataSourceSelector.tsx`, `DatasetChannelSelector.tsx`, `RunSelector.tsx`, `TelemetryUploadPanel.tsx`, `AnalysisConfiguration.tsx`, `AdvancedOptions.tsx`, and `AnalysisSummary.tsx`.
- **Page Orchestrator (`frontend/src/pages/TelemetryPage.tsx`):** Synchronizes `?run=`, `?runB=`, and `?channel=` URL parameters and composes the guided workflow with the existing results, comparison, replay, and investigation views.

## 11. Results & anomaly investigation (Phase 5)

- **Overlap & Summary Utilities (`frontend/src/utils/intervalOverlap.ts`):** Pure helpers (`computeScoreSummaryStats`, `computeIntervalGroundTruthSummary`, `computeChannelGroundTruthBreakdown`) matching backend `detection_delay_steps` and IoU overlap semantics without inventing metrics.
- **Results & Investigation Components (`frontend/src/components/telemetry/`):**
  - `AnalysisSummary.tsx`: Structured completion summary, zero-detection state, score vs. threshold summary, ground-truth coverage, and optional run-level benchmark strip.
  - `ScoreTimelineChart.tsx`: Interactive hover readout, `indexOffset` alignment for context windows, and synchronized interval band selection (`selectedIntervalIndex`, `onSelectInterval`).
  - `IntervalsTableCard.tsx`: Displays ground-truth overlap, detection delay, top contributing channels, and CSV/JSON exports.
  - `IntervalInvestigationPanel.tsx`: Structured Interval Overview, Ranked Channel Evidence, aligned Bounded Telemetry Context Window, Ground-Truth Overlap, and `Previous Interval` / `Next Interval` navigation.
  - `StreamReplayPlayer.tsx` & `RunComparisonView.tsx`: Step scrubber + completion banner for simulated chronological replay, and side-by-side comparison table with ground-truth breakdown and non-equivalence disclaimer.
