# SoundField Lab deployment

The public process serves the production Angular bundle and forwards only the health, coverage and path routes to the loopback C++20 service. The Node gateway uses built-in modules only. No npm packages, repository history or development servers are required at runtime.

## Topology

```mermaid
flowchart LR
  Browser -->|HTTPS| Render[Render Web Service]
  subgraph Container
    Gateway[Node 24 gateway] --> Assets[Angular browser files]
    Gateway -->|loopback HTTP| Native[C++20 server]
  end
  Render -->|PORT| Gateway
  Render -->|health| Gateway
```

The [Dockerfile](../../Dockerfile) installs locked dependencies with npm ci. The native stage depends on the UI output to serialize heavy builds. It compiles Release with one worker and runs CTest. Only the native executable, browser files, Angular notices and [gateway](../../deploy/server.mjs) are copied into the runtime base. Source maps, development dependencies, tests and CMake outputs stay outside the public directory. Header digests and the npm lock constrain dependencies, while the base tags and Debian package repositories can still change between builds.

## Build and verify

Run from the repository root with Docker and Node 24. The build checks formatting and runs Angular tests and CTest in separate stages, with one C++ compilation at a time. The final image runs as the unprivileged node user.

```sh
docker build -t soundfield-demo .
docker run --rm --memory 512m --cpus 1 --name soundfield-demo -p 127.0.0.1:10000:10000 soundfield-demo
```

From a second terminal, run the smoke test and open [the planner](http://127.0.0.1:10000/).

```sh
node deploy/smoke.mjs http://127.0.0.1:10000
```

The smoke test checks the served JavaScript, the health endpoint, all six reference levels, first-order reflections, listener paths, invalid input and the static file boundary.

The [workflow](../../.github/workflows/demo.yml) checks documentation links before building. The image build runs formatting, frontend tests, production compilation and native tests once. CI runs the image with PORT=12000, one CPU and a 512 MiB memory ceiling. These are CI limits. The job has a 25-minute timeout, read-only repository access and per-ref cancellation. It runs on pull requests, pushes to main or deploy/render-demo and manual dispatch. It does not publish images or deploy.

## Render Free

1. The live Web Service already exists. For a fresh setup select the public repository at https://github.com/Thiagof99/SoundField-Lab and choose branch `deploy/render-demo`. Keep the root directory empty, select Docker and use the root Dockerfile.
2. Choose Free, use `/api/v1/health` for health checks and select manual deployment. The root render.yaml contains the equivalent Blueprint settings. The platform supplies PORT. No API keys, persistent disks or databases are needed.
3. Wait for Live, then run `node deploy/smoke.mjs https://soundfield-lab.onrender.com` once after an authorized deployment of the existing service. For another instance substitute its own URL. Check a fresh browser session, speaker dragging, the Reflections example, Paths and the 3D view before sharing the public URL.
4. After a future merge, change the tracked branch before deleting the demo branch. Deploy a tested commit manually. Roll back by redeploying the last verified commit if the smoke test fails.

A free service may sleep after 15 minutes without traffic. The first page load may take about a minute. Check workspace bandwidth, build limits and spending settings before sharing widely. [Render Free service limits](https://render.com/docs/free).

## Runtime and data

The gateway listens on 0.0.0.0 and uses PORT (default 10000). The optional --local flag restricts it to loopback for development tests. Only the gateway is public. C++ listens on 127.0.0.1:8080, or 8081 if PORT is 8080. The gateway caps JSON at 64 KiB and allows three concurrent calculations. The shared request budget refills at eight per second with an initial burst of sixteen. This protects a small demo instance and may return HTTP 429 to simultaneous users. A disconnected client does not guarantee cancellation inside the C++ engine. The backend also enforces its own computation limits.

Projects, images and drafts are stored in the visitor's browser under the site's origin. Only acoustic inputs and selected listener data go to the calculation endpoints. The gateway does not log request bodies. Avoid confidential venue data on a public demo. This project illustrates horizontal acoustic estimates and is not a calibrated engineering tool.


## Shutdown and rollback

On SIGTERM or SIGINT the Node server stops accepting connections and lets active responses drain. The C++ child stays alive until the server closes. Remaining connections are closed after 3.5 seconds with a four-second process deadline. The upstream request timeout during normal service is 15 seconds. Long calculations can still be interrupted during shutdown.

For each release record the last healthy service commit and environment, build the intended revision and verify the nondefault port locally. Keep the existing branch and manual deployment setting until the revision has been reviewed. The [Blueprint](../../render.yaml) declares a Docker web service with the API health path and automatic deployment off. Confirm the tracked branch in Render separately.

If health, reference values, browser startup or saved-project import regress, select the previous healthy deployment in Render and roll back or manually deploy its verified commit. Confirm the running revision, check health and smoke once, then revisit a project in the same browser origin. No database migration is required. Keep local JSON exports before clearing data. Do not use the public service for benchmarks or concurrency checks.
