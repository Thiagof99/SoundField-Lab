FROM node:24-bookworm-slim AS ui
WORKDIR /ui
ENV NG_BUILD_MAX_WORKERS=1 GOMAXPROCS=1 VITEST_MAX_WORKERS=1 CI=true
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run format:check && npm test && npm run build -- --configuration production

# Copy the UI first to keep memory-heavy compilers from running together.
FROM debian:bookworm-slim AS native
COPY --from=ui /ui/dist/soundfield-lab/browser/ /web/
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates cmake g++ make && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY backend/ ./
RUN cmake -S . -B /build -DCMAKE_BUILD_TYPE=Release \
    -DSOUNDFIELD_BUILD_SERVER=ON -DBUILD_TESTING=ON \
 && cmake --build /build --parallel 1 \
 && ctest --test-dir /build --no-tests=error --output-on-failure -j 1

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV PORT=10000 NODE_ENV=production
COPY --from=native /build/soundfield_server ./
COPY --from=native /web/ ./public/
COPY --from=ui /ui/dist/soundfield-lab/3rdpartylicenses.txt ./
COPY deploy/server.mjs ./
USER node
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(async r=>{if(!r.ok||(await r.json()).status!=='ok')process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
