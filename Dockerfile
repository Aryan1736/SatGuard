FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SATGUARD_RUNS_ROOT=/app/artifacts/runs \
    SATGUARD_DATA_ROOT=/app/data/raw/smap_msl \
    SATGUARD_MANIFEST_PATH=/app/data/processed/smap_msl_manifest.json

WORKDIR /app

COPY pyproject.toml README.md ./
COPY src ./src
COPY configs ./configs
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Install CPU-only PyTorch first so pip install . does not pull CUDA wheels,
# while keeping pyproject.toml dependencies unchanged.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch \
    && pip install --no-cache-dir . \
    && sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
    && chmod +x /usr/local/bin/docker-entrypoint.sh \
    && useradd --create-home --shell /bin/bash satguard \
    && mkdir -p /app/artifacts/runs /app/data/raw/smap_msl /app/data/processed \
    && python -m satguard.training.experiment \
         --config /app/configs/phase1_baseline.yaml \
         --synthetic \
         --output-dir /app/artifacts/runs/synthetic_demo \
    && chown -R satguard:satguard /app

USER satguard

EXPOSE 8000

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["uvicorn", "satguard.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
