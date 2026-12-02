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
        build_comparison_summary_dataframe,
        check_run_comparison_compatibility,
        discover_runs,
        discovered_runs_summary_dataframe,
        export_intervals_csv,
        export_intervals_json,
        filter_channels,
        filter_runs,
        format_interval_channel_evidence,
        intervals_to_dataframe,
        load_channel_ground_truth,
        load_channel_telemetry_from_dataset,
        parse_uploaded_telemetry,
        run_dashboard_inference,
        validate_comparison_results,
    )
except ModuleNotFoundError:
    from dashboard_helpers import (  # type: ignore[no-redef]
        DEFAULT_DATA_ROOT,
        DEFAULT_RUNS_ROOT,
        LoadedGroundTruth,
        LoadedTelemetry,
        RunMetadata,
        build_comparison_summary_dataframe,
        check_run_comparison_compatibility,
        discover_runs,
        discovered_runs_summary_dataframe,
        export_intervals_csv,
        export_intervals_json,
        filter_channels,
        filter_runs,
        format_interval_channel_evidence,
        intervals_to_dataframe,
        load_channel_ground_truth,
        load_channel_telemetry_from_dataset,
        parse_uploaded_telemetry,
        run_dashboard_inference,
        validate_comparison_results,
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


def _build_comparison_score_figure(
    primary_run: RunMetadata,
    primary_result: BatchInferenceResult,
    secondary_run: RunMetadata,
    secondary_result: BatchInferenceResult,
    ground_truth: LoadedGroundTruth | None,
) -> go.Figure:
    """Build interactive Plotly chart comparing two runs' scores, thresholds, and intervals."""
    fig = go.Figure()
    x_idx = np.arange(primary_result.n_timesteps)

    fig.add_trace(
        go.Scatter(
            x=x_idx,
            y=primary_result.timestep_scores,
            mode="lines",
            name=f"Primary: {primary_run.run_id} ({primary_run.model_type})",
            line={"color": "#2563eb", "width": 1.6},
        )
    )
    fig.add_trace(
        go.Scatter(
            x=x_idx,
            y=secondary_result.timestep_scores,
            mode="lines",
            name=f"Secondary: {secondary_run.run_id} ({secondary_run.model_type})",
            line={"color": "#ea580c", "width": 1.5, "dash": "dot"},
        )
    )
    fig.add_hline(
        y=primary_result.threshold,
        line_dash="dash",
        line_color="#2563eb",
        annotation_text=f"Primary Thresh ({primary_result.threshold:.4f})",
        annotation_position="top right",
    )
    fig.add_hline(
        y=secondary_result.threshold,
        line_dash="dashdot",
        line_color="#ea580c",
        annotation_text=f"Secondary Thresh ({secondary_result.threshold:.4f})",
        annotation_position="bottom right",
    )

    for interval in primary_result.intervals:
        fig.add_vrect(
            x0=interval.start_idx,
            x1=interval.end_idx,
            fillcolor="rgba(37, 99, 235, 0.14)",
            line_width=1,
            line_color="rgba(37, 99, 235, 0.45)",
        )
    for interval in secondary_result.intervals:
        fig.add_vrect(
            x0=interval.start_idx,
            x1=interval.end_idx,
            fillcolor="rgba(234, 88, 12, 0.12)",
            line_width=1,
            line_dash="dot",
            line_color="rgba(234, 88, 12, 0.55)",
        )
    if ground_truth is not None:
        for gt_start, gt_end in ground_truth.intervals:
            fig.add_vrect(
                x0=gt_start,
                x1=gt_end,
                fillcolor="rgba(13, 148, 136, 0.14)",
                line_width=1.5,
                line_dash="dash",
                line_color="rgba(13, 148, 136, 0.85)",
            )

    fig.add_trace(
        go.Scatter(
            x=[None],
            y=[None],
            mode="markers",
            marker={"size": 10, "color": "rgba(37, 99, 235, 0.45)", "symbol": "square"},
            name="Primary Detected Interval",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=[None],
            y=[None],
            mode="markers",
            marker={"size": 10, "color": "rgba(234, 88, 12, 0.45)", "symbol": "square"},
            name="Secondary Detected Interval",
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

    fig.update_layout(
        title="Run Comparison: Anomaly Scores & Saved Thresholds",
        xaxis_title="Timestep Index",
        yaxis_title="Anomaly Score",
        hovermode="x unified",
        height=380,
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


def _render_discovered_runs_summary(valid_runs: tuple[RunMetadata, ...]) -> None:
    """Render a compact cross-run summary table from discovered run metadata."""
    with st.expander(f"Discovered Runs Summary ({len(valid_runs)})", expanded=False):
        st.caption(
            "Aggregate metrics are read directly from each run's saved `run_summary.json`. "
            "Runs may use different datasets, subsets, or protocols."
        )
        st.dataframe(
            discovered_runs_summary_dataframe(valid_runs),
            use_container_width=True,
            hide_index=True,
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

    all_runs_map = {run.run_id: run for run in discovery.valid_runs}

    with st.sidebar:
        st.header("Run Filtering")
        include_synthetic = st.checkbox("Include synthetic runs", value=True)
        available_models = sorted({run.model_type for run in discovery.valid_runs})
        selected_models = st.multiselect(
            "Filter by model type",
            options=available_models,
            default=[],
        )
        available_subsets = sorted(
            {run.subset for run in discovery.valid_runs if run.subset is not None}
        )
        selected_subsets: list[str] = []
        if available_subsets:
            selected_subsets = st.multiselect(
                "Filter by subset",
                options=available_subsets,
                default=[],
            )

    filtered_runs = filter_runs(
        discovery.valid_runs,
        model_types=selected_models or None,
        subsets=selected_subsets or None,
        include_synthetic=include_synthetic,
    )
    if not filtered_runs:
        st.warning("No experiment runs match the current run filters.")
        _render_discovered_runs_summary(discovery.valid_runs)
        return

    with st.sidebar:
        st.header("Run & Channel Selection")
        run_map = {run.run_id: run for run in filtered_runs}
        selected_run_id = st.selectbox("Experiment Run", options=list(run_map.keys()))
        run_meta = run_map[selected_run_id]

        if run_meta.is_synthetic:
            st.warning("Synthetic run selected (not real spacecraft telemetry).")

        channel_search = st.text_input("Filter channels (ID)", value="")
        channel_status_labels = {
            "all": "All channels",
            "missed_events": "Channels with missed events",
            "false_alarms": "Channels with false alarms",
        }
        channel_status = st.selectbox(
            "Channel evaluation filter",
            options=list(channel_status_labels.keys()),
            format_func=lambda key: channel_status_labels[key],
        )
        filtered_channels = filter_channels(
            run_meta,
            search_query=channel_search,
            status_filter=channel_status,
        )

    if not filtered_channels:
        st.warning(
            f"No channels in `{selected_run_id}` match the current channel filters "
            "(or saved channel evaluation metrics are unavailable)."
        )
        _render_discovered_runs_summary(discovery.valid_runs)
        return

    with st.sidebar:
        selected_channel_id = st.selectbox("Channel", options=list(filtered_channels))

        compare_options = ["None"] + [
            run.run_id for run in discovery.valid_runs if run.run_id != run_meta.run_id
        ]
        secondary_run_id = st.selectbox("Compare with run (optional)", options=compare_options)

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
            _render_discovered_runs_summary(discovery.valid_runs)
            return
    else:
        loaded_telemetry, load_msg = load_channel_telemetry_from_dataset(
            run_meta=run_meta,
            channel_id=selected_channel_id,
            data_root=data_root,
        )
        if loaded_telemetry is None:
            st.info(load_msg or "Telemetry data is unavailable for the selected channel.")
            _render_discovered_runs_summary(discovery.valid_runs)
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

    comparison_run: RunMetadata | None = None
    comparison_result: BatchInferenceResult | None = None
    if secondary_run_id != "None":
        candidate_run = all_runs_map[secondary_run_id]
        is_compat, compat_reason = check_run_comparison_compatibility(
            primary_run=run_meta,
            secondary_run=candidate_run,
            channel_id=selected_channel_id,
            is_uploaded=loaded_telemetry.is_uploaded,
        )
        if not is_compat:
            st.warning(f"Run comparison unavailable: {compat_reason}")
        else:
            try:
                candidate_result = run_dashboard_inference(
                    run_dir=candidate_run.run_dir,
                    channel_id=selected_channel_id,
                    telemetry=loaded_telemetry.telemetry,
                    merge_gap_steps=merge_gap_steps,
                    min_interval_steps=min_interval_steps,
                )
            except (FileNotFoundError, ArtifactValidationError, ValueError) as exc:
                st.warning(
                    f"Secondary run `{secondary_run_id}` could not be scored on "
                    f"`{selected_channel_id}`: {exc}"
                )
            else:
                scores_ok, score_reason = validate_comparison_results(result, candidate_result)
                if not scores_ok:
                    st.warning(f"Run comparison unavailable: {score_reason}")
                else:
                    comparison_run = candidate_run
                    comparison_result = candidate_result

    if comparison_run is not None and comparison_result is not None:
        st.subheader(f"Two-Run Comparison: `{run_meta.run_id}` vs. `{comparison_run.run_id}`")
        st.caption(
            "Both runs scored on the same telemetry using their own saved validation thresholds. "
            "Sharing a channel ID does not imply identical training or evaluation protocols."
        )
        st.plotly_chart(
            _build_comparison_score_figure(
                primary_run=run_meta,
                primary_result=result,
                secondary_run=comparison_run,
                secondary_result=comparison_result,
                ground_truth=ground_truth,
            ),
            use_container_width=True,
        )
        st.dataframe(
            build_comparison_summary_dataframe(
                primary_run=run_meta,
                primary_result=result,
                secondary_run=comparison_run,
                secondary_result=comparison_result,
                channel_id=selected_channel_id,
            ),
            use_container_width=True,
            hide_index=True,
        )

    st.subheader("Detected Anomaly Intervals")
    csv_payload = export_intervals_csv(
        result=result,
        run_meta=run_meta,
        merge_gap_steps=merge_gap_steps,
        min_interval_steps=min_interval_steps,
    )
    json_payload = export_intervals_json(
        result=result,
        run_meta=run_meta,
        merge_gap_steps=merge_gap_steps,
        min_interval_steps=min_interval_steps,
        comparison_result=comparison_result,
        comparison_run=comparison_run,
    )
    dl_col1, dl_col2 = st.columns(2)
    with dl_col1:
        st.download_button(
            label="Export Primary Intervals (CSV)",
            data=csv_payload,
            file_name=f"{run_meta.run_id}_{selected_channel_id}_intervals.csv",
            mime="text/csv",
            help="Downloads detected intervals and provenance for the primary run only.",
        )
    with dl_col2:
        st.download_button(
            label="Export Intervals + Provenance (JSON)",
            data=json_payload,
            file_name=f"{run_meta.run_id}_{selected_channel_id}_intervals.json",
            mime="application/json",
        )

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

    _render_discovered_runs_summary(discovery.valid_runs)


if __name__ == "__main__":
    main()
