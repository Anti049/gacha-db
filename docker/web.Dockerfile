# Web app (Phase 12.1): SvelteKit built with adapter-node, served by Bun.
# Build stage: the whole workspace (the web app imports the packages as source) and the SvelteKit build.
FROM oven/bun:1.4 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
RUN cd apps/web && bun --bun vite build

# Runtime dependencies only (no Playwright, Vitest or Biome): a second, production install.
FROM oven/bun:1.4 AS deps
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile --production

# Run stage: the production install as a whole (Bun's isolated installs keep each package's dependencies in
# that package's own node_modules, linked into the shared store) plus the adapter-node output. sharp and resvg
# are native modules loaded at run time. Writes go only to /data; run as your Unraid user (compose `user:`).
FROM oven/bun:1.4-slim
WORKDIR /app
COPY --from=deps /app ./
COPY --from=build /app/apps/web/build ./apps/web/build
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD bun -e "fetch('http://localhost:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "apps/web/build/index.js"]
