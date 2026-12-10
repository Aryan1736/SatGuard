# SatGuard 2.0 — Frontend Guidelines

## 1. Design direction

Retain SatGuard's existing deep-space identity and evolve it into a polished, restrained mission-control experience.

- Deep navy / near-black foundations.
- Controlled cyan/blue accents for navigation, focus, and informational states.
- Clear semantic colors for normal, warning, and anomaly states.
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
