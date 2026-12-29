# SoundField Lab deployment

The public process serves the production Angular bundle and forwards only the health, coverage and path routes to the loopback C++20 service. The calculation engine and its JSON contract stay unchanged. The Node gateway uses built-in modules only. No npm packages, repository history or development servers are required at runtime.

## Build and verify

Run from the repository root with Docker and Node 24. The build runs Angular tests and CTest in separate stages, with one C++ compilation at a time. The final image runs as the unprivileged node user.

```sh
docker build -t soundfield-demo .
docker run --rm --name soundfield-demo -p 127.0.0.1:10000:10000 soundfield-demo
```

From a second terminal, run the smoke test and open [the planner](http://127.0.0.1:10000/).

```sh
node deploy/smoke.mjs http://127.0.0.1:10000
```

The smoke test checks the served JavaScript, the health endpoint, all six reference levels, first-order reflections, listener paths, invalid input and the static file boundary.

## Render Free

1. Create a Web Service from the public repository at https://github.com/Thiagof99/SoundField-Lab and choose branch `deploy/render-demo`. Keep the root directory empty, select Docker and use the root Dockerfile.
2. Choose Free, use `/api/v1/health` for health checks and select manual deployment. The root render.yaml contains the equivalent Blueprint settings. The platform supplies PORT. No API keys, persistent disks or databases are needed.
3. Wait for Live, then run `node deploy/smoke.mjs https://YOUR-SERVICE.onrender.com` with the actual service URL. Check a fresh browser session, speaker dragging, the Reflections example, Paths and the 3D view before sharing the public URL.
4. After a future merge, change the tracked branch before deleting the demo branch. Deploy a tested commit manually. Roll back by redeploying the last verified commit if the smoke test fails.

A free service may sleep after 15 minutes without traffic. The first page load may take about a minute. Check workspace bandwidth, build limits and spending settings before sharing widely. [Render Free service limits](https://render.com/docs/free).

## Runtime and data

The gateway listens on 0.0.0.0 and uses PORT (default 10000). Only the gateway is public. C++ listens on 127.0.0.1:8080, or 8081 if PORT is 8080. The gateway caps JSON at 64 KiB and allows three concurrent calculations. The shared request budget refills at eight per second with an initial burst of sixteen. This protects a small demo instance and may return HTTP 429 to simultaneous users. A disconnected client does not guarantee cancellation inside the C++ engine. The backend also enforces its own computation limits.

Projects, images and drafts are stored in the visitor's browser under the site's origin. Only acoustic inputs and selected listener data go to the calculation endpoints. The gateway does not log request bodies. Avoid confidential venue data on a public demo. This project illustrates horizontal acoustic estimates and is not a calibrated engineering tool.
