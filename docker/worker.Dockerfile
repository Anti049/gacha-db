# Worker (Phase 12.2): scheduled syncs, alerts and the internal run API. Bun runs the TypeScript directly;
# Tesseract reads the Polychrome amounts on event art (OCR source).
FROM oven/bun:1.4-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr ca-certificates \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile --production
ENV NODE_ENV=production DATA_DIR=/data
EXPOSE 8788
HEALTHCHECK --interval=60s --timeout=5s CMD bun -e "fetch('http://localhost:8788/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "apps/worker/src/main.ts"]
