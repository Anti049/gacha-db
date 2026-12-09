# HoYoLAB sidecar (Phase 12.3): uv installs the locked environment; uvicorn serves FastAPI. No volume: the
# sidecar keeps nothing; cookies are sealed and stored by the worker.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PATH="/app/.venv/bin:$PATH"
COPY services/hoyo-sidecar/pyproject.toml services/hoyo-sidecar/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY services/hoyo-sidecar/src ./src
RUN useradd -r app && chown -R app /app
USER app
EXPOSE 8787
HEALTHCHECK --interval=60s --timeout=5s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8787/health').status==200 else 1)"
# The locked virtualenv's own uvicorn: no uv (and no uv cache) is needed at run time.
CMD ["uvicorn", "sidecar.main:app", "--app-dir", "src", "--host", "0.0.0.0", "--port", "8787"]
