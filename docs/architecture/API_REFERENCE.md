# SatGuard API Reference

This is a navigation-level reference for the FastAPI endpoints present in the repository snapshot. The implementation in `src/satguard/api/app.py` and request/response definitions in `src/satguard/api/schemas.py` are authoritative. Always inspect those files before changing an endpoint or documenting field-level contracts.

Base URL in local development and Docker Compose is controlled by the frontend environment configuration (`VITE_API_BASE_URL`, defaulting to `/api`, which is proxied to `http://localhost:8000` in Vite dev and `http://api:8000` in Docker Compose Nginx). Do not hardcode a deployment URL in components.

## Endpoints

| Method | Path | Purpose | Notes |
|---|---|---|---|
| `GET` | `/health` | API readiness and available run IDs | Returns service/version and whether the runs root exists. |
| `GET` | `/demo/scenario` | Resolve a self-contained demo scenario | Prefers verified NASA SMAP (`e4_forecasting_cnn_smap52` / `e1_robust_zscore_smap52` / `e3_reconstruction_autoencoder_smap52` on `P-1`), falls back to `synthetic_demo` (`SYN-1`), or returns `available: false` with recovery hints. |
| `POST` | `/score` | Score a telemetry batch using saved artifacts | Requires a compatible `run_id` and `channel_id`. |
| `GET` | `/runs` | List valid experiment runs | Optional filters: `model_type`, `dataset`, `q`. |
| `GET` | `/runs/{run_id}` | Read metadata for one experiment run | Returns frontend-facing run metadata including optional `feature_indices` and `expected_input_n_features`. |
| `GET` | `/runs/{run_id}/evaluation` | Read per-channel evaluation metrics for one run | Extracts per-channel threshold and evaluation metrics from `run_summary.json` without loading models. |
| `GET` | `/research/artifacts` | Read recorded research summaries under `runs_root` | Returns `leaderboard`, `threshold_sensitivity`, and `multichannel_ablation` sections with `available: false` when absent. |
| `POST` | `/telemetry/upload` | Parse and validate an uploaded `.npy` or `.csv` file | Multipart upload; does not persist the uploaded file. Optional `run_id` and `channel_id` must be supplied together for artifact compatibility validation via `select_model_features`. |
| `GET` | `/datasets/smap-msl/channels` | List manifest-backed SMAP/MSL channels | Optional `included_only` query parameter. |
| `GET` | `/datasets/smap-msl/channels/{channel_id}/telemetry` | Read held-out test telemetry for a manifest-validated channel | Read-only test split. |
| `GET` | `/datasets/smap-msl/channels/{channel_id}/ground-truth` | Read ground-truth intervals for a channel | Availability depends on labels and manifest/data files. |
| `POST` | `/investigate` | Score telemetry and return evidence-based interval investigations | Uses saved artifacts; optional ground-truth inclusion is controlled by request schema. |
| `POST` | `/stream/replay` | Chronologically replay telemetry through the streaming inference session | Request is processed without persistent server session state. |

## Contract and behavior notes

- Request and response fields are defined by Pydantic models in `src/satguard/api/schemas.py`.
- The API resolves run artifacts under the configured runs root and validates path-safe identifiers.
- Dataset channel endpoints resolve data through the validated manifest.
- Upload validation is limited by the configured maximum upload size and accepted parser formats; inspect `src/satguard/data/upload.py` for exact constraints.
- `/score`, `/investigate`, and `/stream/replay` require model artifacts compatible with the requested run/channel.
- Missing run artifacts, unavailable datasets, invalid payloads, and unavailable ground truth have distinct response behavior. Inspect route handlers and tests before changing frontend error handling.
- The frontend should call the shared client in `frontend/src/api/client.ts`; do not scatter raw `fetch` calls across pages without an explicit architectural reason.

## How to verify the live API contract

1. Inspect `src/satguard/api/app.py` for route registration and behavior.
2. Inspect `src/satguard/api/schemas.py` for request/response schemas.
3. Inspect `tests/` for edge cases and expected status codes.
4. Inspect `frontend/src/api/client.ts` and `frontend/src/api/types.ts` for frontend usage.
5. Run the API tests after any contract change and update this document plus the relevant architecture/feature docs.

Do not treat this overview as a substitute for generated OpenAPI documentation or schema definitions.
