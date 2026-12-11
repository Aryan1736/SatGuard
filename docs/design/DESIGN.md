---
version: "alpha"
name: "SatGuard — Editorial Deep-Space Telemetry Design System"
description: "Near-black editorial space-infrastructure aesthetic with crisp hairline grids, rectangular navigation tiles, warm orange-red accents, and high-clarity telemetry research views."
---

# SatGuard Design System (`DESIGN.md`)

> **Scope & Status:** Authoritative design specification for the SatGuard React UI (`frontend/`). Covers both the public landing page (`/`) and the research workspace (`/demo`, `/overview`, `/runs`, `/telemetry`, `/research`). SatGuard is a research-driven prototype for NASA SMAP/MSL telemetry anomaly detection; it is **not** flight-qualified or suitable for operational spacecraft monitoring, and anomaly scores do not diagnose physical root causes.

---

## Overview

### Design Philosophy

SatGuard's visual identity combines **editorial aerospace restraint** with **technical precision**:

1. **Near-Black Atmospheric Depth:** Anchor the entire product on a true near-black void (`#050506`) with a single restrained planetary/orbital backdrop on the landing hero—no busy particle networks, no cyan-magenta neon gradients, and no glowing cards.
2. **Architectural Hairline Grids:** Use crisp `1px` structural dividers (`#1E1E24`, `#27272F`) and sharp-to-subtle rectangular geometry (`0px`–`4px` radii) to organize content into calm, asymmetric quadrants.
3. **Sparing Warm Accent:** Reserve warm aerospace vermilion/orange-red (`#F25C38`) for primary calls to action, section kickers, active workspace indicators, and model-detected anomaly intervals.
4. **Honest Visual Epistemology:** Clearly distinguish model-detected anomaly intervals (`#F25C38`), validation-selected thresholds (`#F59E0B`), and NASA benchmark ground-truth labels (`#38BDF8`), while keeping plain-language explanations accessible to non-technical visitors.

### Reference Direction & Legacy Cleanup

- **Primary Visual Reference:** TensorStax editorial space-infrastructure layout (near-black `#050506` canvas, partial planetary terminator backdrop, large clean grotesque headline, `1px`-bordered rectangular top-right navigation tiles with corner indicator dots, split-arrow rectangular CTAs, and `1px`-divided 2-column editorial sections with monospace kickers and green status dots).
- **Superseded Decisions (from retired `design_ref.md`):** The prior `constellation-field` (`#070B1A` blue-navy, `#7FE3FF` cyan / `#E86BFF` magenta gradients, floating rounded-pill navbar, and dense particle mesh) is **retired**. Preserved from prior decisions: tabular monospace telemetry numerals, `prefers-reduced-motion` static fallbacks, WCAG AA contrast (`>= 4.5:1`), and non-operational research disclaimers.

### Existing Product & Codebase Constraints

Verified against `AGENTS.md`, `ARCHITECTURE.md`, `FEATURES.md`, `PROJECT_PLAN.md`, `frontend/package.json`, and `frontend/src/`:

- **Stack:** React `19.0.0`, TypeScript `~5.7.2`, `react-router-dom` `^7.4.0`, Vite `^6.2.0`, `three` + `@types/three` (lazy-loaded), Vitest `^3.0.8`. No CSS framework is used; styles live in `frontend/src/styles/` (`tokens.css`, `global.css`, `landing.css`, `demo.css`, `overview.css`, `runs.css`, `telemetry.css`, `research.css`).
- **Routes & APIs:** `/` (Landing), `/demo` (`DemoPage` via `GET /demo/scenario`, `POST /score`, `POST /investigate`), `/overview` (`OverviewPage` via `GET /health`), `/runs` (`RunsPage` via `GET /runs`, `GET /runs/{run_id}`, `GET /runs/{run_id}/evaluation`), `/telemetry` (`TelemetryPage` via `GET /datasets/smap-msl/*`, `POST /telemetry/upload`, `POST /score`, `POST /investigate`, `POST /stream/replay`), `/research` (`ResearchPage` via `GET /research/artifacts`, `GET /runs`, `GET /runs/{run_id}/evaluation`).
- **Preserved 3D Asset:** Official NASA/JPL-Caltech SMAP `.glb` model (`frontend/public/models/smap.glb`, `3.37 MB` WebP-optimized, Public Domain under NASA Media Usage Guidelines) with attribution (`3D Model: NASA/JPL-Caltech SMAP (Public Domain)`) and SVG fallback if WebGL is unavailable.

---

## Colors

```yaml
colors:
  primary: "#F25C38"
  on-primary: "#050506"
  secondary: "#F4F4F6"
  tertiary: "#A1A1AA"
  canvas: "#050506"
  surface: "#0B0B0E"
  surface-elevated: "#121217"
  surface-hover: "#18181F"
  border-subtle: "#1E1E24"
  border-default: "#27272F"
  border-strong: "#3A3A46"
  text-primary: "#F4F4F6"
  text-secondary: "#A1A1AA"
  text-muted: "#8A8A96"
  ok: "#3FB950"
  ok-bg: "#0D2414"
  warning: "#F59E0B"
  warning-bg: "#261C0A"
  anomaly: "#F25C38"
  anomaly-bg: "#2B120C"
  error: "#EF4444"
  error-bg: "#2A1012"
  telemetry-line: "#A1A1AA"
  score-line: "#F4F4F6"
  threshold-line: "#F59E0B"
  ground-truth: "#38BDF8"
  ground-truth-bg: "#0C212E"
```

### Semantic Color Rules

- **Canvas & Surfaces:** `canvas` (`#050506`) is the global page background; `surface` (`#0B0B0E`) and `surface-elevated` (`#121217`) separate workspace panels using `1px` hairline borders rather than drop shadows.
- **Text Contrast:** `text-primary` (`#F4F4F6` on `#050506`, `> 18:1`), `text-secondary` (`#A1A1AA`, `> 7.8:1`), and `text-muted` (`#8A8A96`, `> 5.4:1`) all exceed WCAG AA.
- **Primary Accent (`#F25C38`):** Used sparingly for the emphasized `Mission Control` nav tile, primary CTA button, split-button arrow cap, section kickers, active workspace nav bar, and model-detected anomaly intervals. On `#F25C38`, dark `#050506` text achieves `5.57:1` contrast.
- **Visual Separation on Charts:** Model detections (`#F25C38` vermilion bands), validation thresholds (`#F59E0B` amber dashed line), and benchmark ground truth (`#38BDF8` sky-cyan bottom track) remain unmistakably distinct.

---

## Typography

SatGuard uses clean, un-ornamented grotesque sans-serif typography (`Space Grotesk`, `Inter`, `system-ui`) for headings and prose, paired with `JetBrains Mono` (`ui-monospace` fallback) for uppercase technical kickers, button labels, channel IDs, and tabular metrics.

```yaml
typography:
  display-xl:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: 3.5rem
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: -0.03em
  h1:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: 2.125rem
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: -0.025em
  h2:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: 1.375rem
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: -0.015em
  h3:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 1.0625rem
    fontWeight: 500
    lineHeight: 1.35
  body-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 1.0625rem
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 0.9375rem
    fontWeight: 400
    lineHeight: 1.55
  label-mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: 0.75rem
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0.08em
  mono-data:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: 0.8125rem
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
```

### Typography Rules

- **Editorial Weight:** Use medium (`500`) for display headlines—never heavy `800` sci-fi display fonts or neon text-glow.
- **Monospace Kickers & Buttons:** Uppercase `label-mono` (`11px`–`12px`, `letter-spacing: 0.08em`) is reserved for section kickers (e.g., `INTRODUCING SATGUARD`), CTA button labels, and active detector lists.
- **Tabular Numerals:** Apply `font-variant-numeric: tabular-nums` to all metrics, timestamps, and chart axes.

---

## Layout

SatGuard uses a **full-bleed editorial grid** (`max-width: 1320px`) on the landing page with `1px` horizontal and vertical hairline dividers, and a **structured workspace shell** (`56px` top bar + `236px` left sidebar + `1360px` max-width main area) for `/demo`, `/overview`, `/runs`, `/telemetry`, and `/research`.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 72px
```

### Grid & Responsive Breakpoints

- **Landing Hero:** Asymmetric layout (`12-column` grid). Left/top-left holds the brand header, `display-xl` headline, and split-arrow CTAs; right/center-right frames the NASA/JPL-Caltech SMAP 3D model against a subtle planetary terminator gradient.
- **Below-the-Fold Editorial Grid:** Full-width `1px` horizontal border (`#1E1E24`) separating the hero from a `50% / 50%` 2-column section split by a `1px` vertical center line on desktop (`>= 1024px`).
- **Breakpoints:**
  - **Mobile (`< 640px`):** Single-column stack, `16px` horizontal padding, collapsed vertical divider, accessible mobile menu drawer for rectangular nav links, horizontal scroll wrapper for metric tables.
  - **Tablet (`640px` – `1023px`):** Compact top navigation (brand left, primary tile + accessible menu toggle right), stacked hero and 2-column sections.
  - **Desktop (`>= 1024px`):** Full rectangular nav row top-right, asymmetric hero + SMAP 3D model, 2-column hairline-divided editorial sections, persistent `236px` workspace sidebar.

---

## Elevation & Depth

Depth is expressed through **tonal contrast and `1px` architectural hairlines**, not drop shadows or glassmorphism blur:

- **Level 0 (Void Canvas):** `#050506`
- **Level 1 (Hairline Container / Card):** `#0B0B0E` with `1px solid #1E1E24`
- **Level 2 (Interactive / Elevated Surface):** `#121217` with `1px solid #27272F`
- **Level 3 (Active Accent Tile):** `#F25C38` solid fill with `#050506` foreground

---

## Shapes

```yaml
rounded:
  none: 0px
  sm: 2px
  md: 4px
  lg: 6px
  full: 9999px
```

- **Navigation Tiles & Split-Arrow Buttons:** Sharp-rectangular (`sm: 2px` or `md: 4px`) — never pill-shaped.
- **Workspace Cards, Inputs, & Chart Frames:** Subtle `md` (`4px`) or `lg` (`6px`) corners.
- **Status Dots:** `full` (`9999px`) for `4px` nav corner dots and `6px` detector status dots.

---

## Components

```yaml
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm} {spacing.md}"
  secondary-button:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm} {spacing.md}"
  nav-tile:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.sm}"
  nav-tile-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  elevated-panel:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  badge-ok:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok}"
    rounded: "{rounded.sm}"
  badge-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
    rounded: "{rounded.sm}"
  badge-anomaly:
    backgroundColor: "{colors.anomaly-bg}"
    textColor: "{colors.anomaly}"
    rounded: "{rounded.sm}"
  badge-error:
    backgroundColor: "{colors.error-bg}"
    textColor: "{colors.error}"
    rounded: "{rounded.sm}"
  input-field:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.sm}"
    height: 38px
  tooltip:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.sm}"
  muted-caption:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text-muted}"
  chart-surface:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.score-line}"
    rounded: "{rounded.md}"
  chart-telemetry:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.telemetry-line}"
  chart-threshold:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.threshold-line}"
  chart-ground-truth:
    backgroundColor: "{colors.ground-truth-bg}"
    textColor: "{colors.ground-truth}"
  error-banner:
    backgroundColor: "{colors.error-bg}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
```

### Component Behavior

- **Rectangular Navigation Tiles (Landing Header):** Top-left brand mark + `SatGuard` wordmark (`<a>` to `/`). Top-right row of `1px`-bordered rectangular tiles (`height: 44px`, `border-color: #27272F`, `2px` radius) with a `4px` indicator dot in the top-right corner and bottom-left label (`How It Works`, `Models`, `Research`, `Experiments`), ending with the solid `#F25C38` `Mission Control` tile. Hover brightens border to `#3A3A46` and shifts surface to `#121217`.
- **Split-Arrow CTA Buttons (Landing Hero):** Two-part rectangular buttons (`height: 44px`, `2px` radius):
  - *Primary (`Enter Mission Control`):* `#F25C38` body with `#050506` uppercase monospace label + `#0B0B0E` right arrow cap (`→` in `#F4F4F6`).
  - *Secondary (`Explore Experiments`):* `#F4F4F6` body with `#050506` uppercase monospace label + `#F25C38` right arrow cap (`→` in `#050506`).
- **Workspace Controls & Tables:** Crisp `1px` `#27272F` borders, `4px` radius, `#121217` inputs, `#F25C38` active sidebar left-rule (`2px`), and `1px` `#1E1E24` table row dividers with `tnum` monospace values.

---

## Do's and Don'ts

- **Do** use crisp rectangular outlined navigation tiles with `1px` borders and corner indicator dots on the landing header.
- **Do** keep `#F25C38` warm orange-red restrained—use it for primary CTAs, kickers, active indicators, and anomaly bands, never as a full-page wash.
- **Do** preserve the NASA/JPL-Caltech SMAP 3D model (`smap.glb`) and its Public Domain attribution inside the hero's planetary/deep-space right zone.
- **Don't** use floating rounded-pill navbars, cyan-to-magenta neon gradients, or dense twinkling star/constellation particle meshes.
- **Don't** invent metrics, hide excluded channels (`D-12`, `T-9`, `P-2`, `T-10`), or imply operational spacecraft flight qualification or fault root-cause diagnosis.

---

## Animation & Motion

- **SMAP 3D Spacecraft:** Slow, restrained orbital auto-rotation (`autoRotateSpeed: 0.35`, `DPR <= 2`, `IntersectionObserver` + `visibilitychange` pause). Stops completely under `prefers-reduced-motion: reduce`.
- **Interactive Transitions:** Fast, crisp `140ms ease-out` border/background transitions on nav tiles, buttons, and workspace rows.
- **No Decorative Particle Canvas:** Retire `ConstellationCanvas` in favor of a static, GPU-light planetary limb / radial terminator backdrop (`CSS` + subtle `SVG` arc if needed) so CPU/GPU budget stays focused on the SMAP 3D model.

---

## Landing Page & Workspace Continuity

- **Landing Page (`/`):**
  1. Top bar: `SatGuard` wordmark left; rectangular outlined nav tiles + `Mission Control` primary tile right.
  2. Hero: Large `Space Grotesk` headline (`Detecting unusual behavior in spacecraft telemetry`), split-arrow CTAs (`Enter Mission Control`, `Explore Experiments`), and the NASA/JPL-Caltech SMAP 3D model against a restrained planetary terminator backdrop.
  3. Below-the-fold hairline grid: Left column (`INTRODUCING SATGUARD` + plain-language telemetry/anomaly explanation + `ACTIVE DETECTORS` green-dot list for `E1`–`E4`); Right column (`BENCHMARK & INTEGRITY` + NASA SMAP/MSL scope + visual epistemology key + non-operational disclaimer).
  4. Bottom strip: Rectangular bordered cells summarizing `E1`–`E4` and pipeline stages.
- **Workspace (`/overview`, `/runs`, `/telemetry`):** Shares `#050506` canvas, `#0B0B0E` panels, `#1E1E24` hairlines, `#F25C38` primary accent, and `JetBrains Mono` `tnum` metrics while preserving all existing API behavior and dual-track chart separation.

---

## Accessibility & Performance

- **Keyboard & Focus:** `2px solid #F25C38` (`2px` offset) `:focus-visible` ring on all tiles, buttons, links, and form controls; `Escape` closes mobile nav drawer.
- **Reduced Motion:** `prefers-reduced-motion: reduce` disables 3D auto-rotation and UI transform transitions.
- **Performance:** Lazy-load Three.js (`SmapModelCanvas`) only on `/`; keep `smap.glb` (`3.37 MB`) cached and dispose WebGL resources on unmount.

---

## Unresolved Decisions

1. **Planetary Terminator Backdrop:** Should the subtle Mars/Earth-limb backdrop behind the SMAP 3D model be a **pure CSS/SVG atmospheric radial limb** (zero extra image asset) or a **curated NASA Public Domain planet-limb image**?
2. **Mobile Navigation Drawer Style:** On `< 768px`, should the rectangular nav tiles collapse into a **bordered rectangular dropdown grid** below the header or a **full-height `#050506` slide-over panel**?
3. **Workspace Redesign Timing:** Confirm that `/overview`, `/runs`, and `/telemetry` will be updated to these tokens in a separate follow-up step after the new landing page is approved.
