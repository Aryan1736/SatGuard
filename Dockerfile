FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SATGUARD_RUNS_ROOT=/app/artifacts/runs \
    SATGUARD_DATA_ROOT=/app/data/raw/smap_msl

WORKDIR /app

COPY pyproject.toml README.md ./
COPY src ./src
COPY app ./app
COPY configs ./configs

# Install CPU-only PyTorch first so pip install . does not pull CUDA wheels,
# while keeping pyproject.toml dependencies unchanged.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch \
    && pip install --no-cache-dir . \
    && useradd --create-home --shell /bin/bash satguard \
    && mkdir -p /app/artifacts/runs /app/data/raw/smap_msl \
    && chown -R satguard:satguard /app

USER satguard

EXPOSE 8000 8501

CMD ["uvicorn", "satguard.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
