"""Streamlit dashboard for SatGuard telemetry anomaly exploration."""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import plotly.graph_objects as go
import streamlit as st

try:
    from app.dashboard_helpers import (
        DEFAULT_DATA_ROOT,
        DEFAULT_RUNS_ROOT,
        LoadedGroundTruth,
        LoadedTelemetry,
        RunMetadata,
        discover_runs,
        format_interval_channel_evidence,
        intervals_to_dataframe,
        load_channel_ground_truth,
        load_channel_telemetry_from_dataset,
        parse_uploaded_telemetry,
        run_dashboard_inference,
    )
except ModuleNotFoundError:
    from dashboard_helpers import (  # type: ignore[no-redef]
        DEFAULT_DATA_ROOT,
        DEFAULT_RUNS_ROOT,
        LoadedGroundTruth,
        LoadedTelemetry,
        RunMetadata,
        discover_runs,
        format_interval_channel_evidence,
        intervals_to_dataframe,
        load_channel_ground_truth,
        load_channel_telemetry_from_dataset,
        parse_uploaded_telemetry,
        run_dashboard_inference,
    )

from satguard.inference import ArtifactValidationError, BatchInferenceResult


def _resolve_env_path(env_var: str, default: Path) -> Path:
    raw = os.environ.get(env_var)
    if raw is not None and raw.strip():
        return Path(raw)
    return default


def _add_interval_overlays(
    fig: go.Figure,
    result: BatchInferenceResult,
    ground_truth: LoadedGroundTruth | None,
) -> None:
    """Add visually distinct overlays for model detections and ground-truth labels."""
    for idx, interval in enumerate(result.intervals):
        fig.add_vrect(
            x0=interval.start_idx,
            x1=interval.end_idx,
            fillcolor="rgba(220, 38, 38, 0.18)",
            line_width=1,
            line_color="rgba(220, 38, 38, 0.55)",
            annotation_text=f"Pred #{idx + 1}" if idx < 10 else None,
            annotation_position="top left",
        )

    if ground_truth is not None:
        for idx, (gt_start, gt_end) in enumerate(ground_truth.intervals):
            fig.add_vrect(
                x0=gt_start,
                x1=gt_end,
                fillcolor="rgba(13, 148, 136, 0.14)",
                line_width=1.5,
                line_dash="dash",
                line_color="rgba(13, 148, 136, 0.85)",
                annotation_text=f"GT #{idx + 1}" if idx < 10 else None,
                annotation_position="bottom left",
            )


def _build_telemetry_figure(
    telemetry: np.ndarray,
    selected_features: list[int],
    result: BatchInferenceResult,
    ground_truth: LoadedGroundTruth | None,
) -> go.Figure:
    """Build interactive Plotly chart for observed telemetry features."""
    fig = go.Figure()
    x_idx = np.arange(telemetry.shape[0])
    for feat_idx in selected_features:
        fig.add_trace(
            go.Scatter(
                x=x_idx,
                y=telemetry[:, feat_idx],
                mode="lines",
                name=f"feature_{feat_idx}",
                line={"width": 1.4},
            )
        )

    # Legend-only dummy traces so interval colors are always self-explanatory.
    fig.add_trace(
        go.Scatter(
            x=[None],
            y=[None],
            mode="markers",
            marker={"size": 10, "color": "rgba(220, 38, 38, 0.45)", "symbol": "square"},
            name="Model Detected Interval",
        )
    )
    if ground_truth is not None:
        fig.add_trace(
            go.Scatter(
                x=[None],
                y=[None],
                mode="markers",
                marker={"size": 10, "color": "rgba(13, 148, 136, 0.55)", "symbol": "square"},
                name="Ground-Truth Label Interval",
            )
        )

    _add_interval_overlays(fig, result=result, ground_truth=ground_truth)
    fig.update_layout(
        title="Observed Telemetry",
        xaxis_title="Timestep Index",
        yaxis_title="Telemetry Value",
        hovermode="x unified",
        height=380,
        margin={"l": 40, "r": 20, "t": 45, "b": 40},
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.02, "xanchor": "left", "x": 0},
    )
    return fig


def _build_score_figure(
    result: BatchInferenceResult,
    ground_truth: LoadedGroundTruth | None,
) -> go.Figure:
    """Build interactive Plotly chart for timestep anomaly scores vs. saved threshold."""
    fig = go.Figure()
    x_idx = np.arange(result.n_timesteps)
    fig.add_trace(
        go.Scatter(
            x=x_idx,
            y=result.timestep_scores,
            mode="lines",
            name="Timestep Anomaly Score",
            line={"color": "#2563eb", "width": 1.6},
        )
    )
    fig.add_hline(
        y=result.threshold,
        line_dash="dash",
        line_color="#dc2626",
        annotation_text=f"Saved Threshold ({result.threshold:.4f})",
        annotation_position="top right",
    )

    fig.add_trace(
        go.Scatter(
            x=[None],
            y=[None],
            mode="markers",
            marker={"size": 10, "color": "rgba(220, 38, 38, 0.45)", "symbol": "square"},
            name="Model Detected Interval",
        )
    )
    if ground_truth is not None:
        fig.add_trace(
            go.Scatter(
                x=[None],
                y=[None],
                mode="markers",
                marker={"size": 10, "color": "rgba(13, 148, 136, 0.55)", "symbol": "square"},
                name="Ground-Truth Label Interval",
            )
        )

    _add_interval_overlays(fig, result=result, ground_truth=ground_truth)
    fig.update_layout(
        title="Anomaly Score & Validation-Selected Threshold",
        xaxis_title="Timestep Index",
        yaxis_title="Anomaly Score",
        hovermode="x unified",
        height=360,
        margin={"l": 40, "r": 20, "t": 45, "b": 40},
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.02, "xanchor": "left", "x": 0},
    )
    return fig


def _render_run_metadata(run_meta: RunMetadata, channel_id: str, result: BatchInferenceResult) -> None:
    """Render concise model, run, and evaluation metadata."""
    col1, col2, col3, col4 = st.columns(4)
    col1.metric("Model Type", run_meta.model_type)
    col2.metric("Channel", channel_id)
    col3.metric("Saved Threshold", f"{result.threshold:.4f}")
    col4.metric("Detected Intervals", len(result.intervals))

    with st.expander("Run & Validation Metadata", expanded=False):
        meta_col1, meta_col2 = st.columns(2)
        with meta_col1:
            st.markdown(f"- **Run ID:** `{run_meta.run_id}`")
            st.markdown(f"- **Timestamp (UTC):** `{run_meta.timestamp_utc or 'unknown'}`")
            st.markdown(f"- **Dataset:** `{run_meta.dataset_name or 'unknown'}`")
            st.markdown(
                f"- **Window Config:** `length={result.window_config.window_length}`, "
                f"`stride={result.window_config.stride}`, "
                f"`rule={result.window_config.label_rule}`"
            )
            st.markdown(f"- **Threshold Method:** `{result.threshold_method}` (validation-selected)")

        with meta_col2:
            channel_rec = run_meta.channel_records.get(channel_id, {})
            eval_rec = channel_rec.get("evaluation")
            if isinstance(eval_rec, dict):
                st.markdown("**Saved Channel Evaluation (Held-out Test):**")
                st.markdown(
                    f"- Precision: `{eval_rec.get('precision', 0.0):.3f}` | "
                    f"Recall: `{eval_rec.get('recall', 0.0):.3f}` | "
                    f"F1: `{eval_rec.get('f1', 0.0):.3f}`"
                )
                st.markdown(
                    f"- Event Recall: `{eval_rec.get('event_recall', 0.0):.3f}` "
                    f"({eval_rec.get('detected_events', 0)}/{eval_rec.get('total_events', 0)}) | "
                    f"FA Events/1k: `{eval_rec.get('false_alarm_events_per_1k_steps', 0.0):.3f}`"
                )
            else:
                st.info("No saved channel-level evaluation metrics in run_summary.json.")

            if run_meta.aggregate_metrics and isinstance(run_meta.aggregate_metrics.get("micro"), dict):
                micro = run_meta.aggregate_metrics["micro"]
                st.markdown("**Saved Run Aggregate (Micro):**")
                st.markdown(
                    f"- F1: `{micro.get('f1', 0.0):.3f}` | "
                    f"Event Recall: `{micro.get('event_recall', 0.0):.3f}` | "
                    f"FA Events/1k: `{micro.get('false_alarm_events_per_1k_steps', 0.0):.3f}`"
                )


def main() -> None:
    """Entry point for the SatGuard Streamlit dashboard."""
    st.set_page_config(page_title="SatGuard Telemetry Dashboard", layout="wide")
    st.title("SatGuard — Spacecraft Telemetry Anomaly Explorer")
    st.caption(
        "Research prototype for inspecting telemetry, anomaly scores, and interval evidence. "
        "Not flight-qualified; anomaly scores indicate unusual behavior, not root-cause diagnosis."
    )

    runs_root = _resolve_env_path("SATGUARD_RUNS_ROOT", DEFAULT_RUNS_ROOT)
    data_root = _resolve_env_path("SATGUARD_DATA_ROOT", DEFAULT_DATA_ROOT)

    discovery = discover_runs(runs_root)
    if not discovery.valid_runs:
        st.warning(
            f"No valid experiment runs found under `{runs_root}`. "
            "Run an experiment first (e.g. `python -m satguard.training.experiment ...`) "
            "to generate `run_summary.json` and channel artifacts."
        )
        if discovery.incomplete_runs:
            with st.expander("Incomplete run directories found"):
                for name, reason in discovery.incomplete_runs:
                    st.write(f"- `{name}`: {reason}")
        return

    with st.sidebar:
        st.header("Run & Channel Selection")
        run_map = {run.run_id: run for run in discovery.valid_runs}
        selected_run_id = st.selectbox("Experiment Run", options=list(run_map.keys()))
        run_meta = run_map[selected_run_id]

        if run_meta.is_synthetic:
            st.warning("Synthetic run selected (not real spacecraft telemetry).")

        selected_channel_id = st.selectbox("Channel", options=list(run_meta.channel_ids))

        st.header("Interval Post-Processing")
        merge_gap_steps = int(
            st.number_input("Merge gap steps", min_value=0, max_value=1000, value=0, step=1)
        )
        min_interval_steps = int(
            st.number_input("Minimum interval steps", min_value=1, max_value=1000, value=1, step=1)
        )

        st.header("Telemetry Input")
        uploaded_file = st.file_uploader(
            "Optional .npy or .csv telemetry",
            type=["npy", "csv"],
            help="Used when raw dataset telemetry is unavailable (e.g., synthetic runs) or to score custom telemetry.",
        )

        if discovery.incomplete_runs:
            with st.expander(f"Skipped incomplete runs ({len(discovery.incomplete_runs)})"):
                for name, reason in discovery.incomplete_runs:
                    st.caption(f"`{name}`: {reason}")

    loaded_telemetry: LoadedTelemetry | None = None
    if uploaded_file is not None:
        try:
            loaded_telemetry = parse_uploaded_telemetry(
                uploaded_file.getvalue(),
                uploaded_file.name,
            )
            st.info(f"Using uploaded telemetry: **{loaded_telemetry.source_label}**")
        except ValueError as exc:
            st.error(f"Invalid uploaded telemetry file: {exc}")
            return
    else:
        loaded_telemetry, load_msg = load_channel_telemetry_from_dataset(
            run_meta=run_meta,
            channel_id=selected_channel_id,
            data_root=data_root,
        )
        if loaded_telemetry is None:
            st.info(load_msg or "Telemetry data is unavailable for the selected channel.")
            return

    try:
        result = run_dashboard_inference(
            run_dir=run_meta.run_dir,
            channel_id=selected_channel_id,
            telemetry=loaded_telemetry.telemetry,
            merge_gap_steps=merge_gap_steps,
            min_interval_steps=min_interval_steps,
        )
    except FileNotFoundError as exc:
        st.error(f"Missing model artifacts for `{selected_run_id}` / `{selected_channel_id}`: {exc}")
        return
    except ArtifactValidationError as exc:
        st.error(f"Corrupt or inconsistent model artifacts: {exc}")
        return
    except ValueError as exc:
        st.error(f"Telemetry could not be scored: {exc}")
        return

    ground_truth, gt_msg = load_channel_ground_truth(
        run_meta=run_meta,
        channel_id=selected_channel_id,
        telemetry_length=loaded_telemetry.n_timesteps,
        data_root=data_root,
        is_uploaded=loaded_telemetry.is_uploaded,
    )

    st.caption(
        f"Data source: `{loaded_telemetry.source_label}` | "
        f"Shape: `{loaded_telemetry.n_timesteps} x {loaded_telemetry.n_features}`"
    )
    if gt_msg is not None:
        st.caption(f"Ground-truth labels: {gt_msg}")

    _render_run_metadata(run_meta=run_meta, channel_id=selected_channel_id, result=result)

    with st.sidebar:
        st.header("Telemetry Plot Features")
        all_features = list(range(loaded_telemetry.n_features))
        selected_features = st.multiselect(
            "Features to plot",
            options=all_features,
            default=[0] if all_features else [],
            format_func=lambda idx: f"feature_{idx}",
        )

    if selected_features:
        st.plotly_chart(
            _build_telemetry_figure(
                telemetry=loaded_telemetry.telemetry,
                selected_features=selected_features,
                result=result,
                ground_truth=ground_truth,
            ),
            use_container_width=True,
        )
    else:
        st.info("Select at least one feature in the sidebar to plot observed telemetry.")

    st.plotly_chart(
        _build_score_figure(result=result, ground_truth=ground_truth),
        use_container_width=True,
    )

    st.subheader("Detected Anomaly Intervals")
    if not result.intervals:
        st.info(
            f"No anomaly intervals detected above saved threshold `{result.threshold:.4f}` "
            f"(with `merge_gap_steps={merge_gap_steps}`, `min_interval_steps={min_interval_steps}`)."
        )
    else:
        intervals_df = intervals_to_dataframe(result)
        st.dataframe(intervals_df, use_container_width=True, hide_index=True)

        st.subheader("Interval Channel-Level Evidence")
        selected_interval_idx = st.selectbox(
            "Inspect detected interval",
            options=list(range(len(result.intervals))),
            format_func=lambda i: (
                f"Interval #{i + 1}: [{result.intervals[i].start_idx}, {result.intervals[i].end_idx}] "
                f"(max_score={result.intervals[i].max_score:.4f})"
            ),
        )
        chosen_interval = result.intervals[selected_interval_idx]
        evidence_df = format_interval_channel_evidence(chosen_interval)
        if evidence_df is None:
            st.info(
                f"Model `{result.model_type}` does not provide per-feature score contributions."
            )
        else:
            top_n = evidence_df.head(15)
            bar_fig = go.Figure(
                go.Bar(
                    x=top_n["feature_name"],
                    y=top_n["score"],
                    marker_color="#2563eb",
                )
            )
            bar_fig.update_layout(
                title=(
                    f"Top Contributing Features for Interval #{selected_interval_idx + 1} "
                    f"[{chosen_interval.start_idx}, {chosen_interval.end_idx}]"
                ),
                xaxis_title="Telemetry Feature",
                yaxis_title="Max Feature Score",
                height=320,
                margin={"l": 40, "r": 20, "t": 45, "b": 40},
            )
            st.plotly_chart(bar_fig, use_container_width=True)

    if ground_truth is not None:
        with st.expander(f"Ground-Truth Label Intervals ({len(ground_truth.intervals)})"):
            for idx, (gt_start, gt_end) in enumerate(ground_truth.intervals):
                cls_tag = (
                    ground_truth.classes[idx]
                    if idx < len(ground_truth.classes)
                    else "unclassified"
                )
                st.write(f"- GT #{idx + 1}: `[{gt_start}, {gt_end}]` (class: `{cls_tag}`)")


if __name__ == "__main__":
    main()
