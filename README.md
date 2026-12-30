# SoundField Lab

**[Open the interactive planner](https://soundfield-lab.onrender.com)** · [Technical documentation](docs/README.md) · [API](docs/api/API_REFERENCE.md) · [Changelog](CHANGELOG.md)

[![Production checks on deploy/render-demo](https://github.com/Thiagof99/SoundField-Lab/actions/workflows/demo.yml/badge.svg?branch=deploy%2Frender-demo)](https://github.com/Thiagof99/SoundField-Lab/actions/workflows/demo.yml)
![C++20](https://img.shields.io/badge/C%2B%2B-20-00599C)
![Angular 22](https://img.shields.io/badge/Angular-22-b52154)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)

SoundField Lab estimates how loudspeaker placement changes sound coverage across a room. Draw an outline, aim the speakers and move a listener through the resulting heatmap. A C++20 solver computes the field. Angular displays the same samples on a floor plan, in a numerical table and in a WebGL scene.

![Standard hall with two sources, the estimated coverage field and a listener at 75.16 dB](docs/assets/workspace.webp)

The public demo runs on Render Free and may take a moment to start after inactivity. Screenshots show the local 1.0.0 candidate. The live build may differ. Use sample layouts when exploring the public service.

## Try it in one minute

Open **Projects** to switch examples. The first scene calculates automatically.

1. **Directional pair** · Select a speaker and drag its gold handle. Watch the beam rotate, then tap the map to compare listener estimates.
2. **L-shaped room** · Follow the level change behind the wall. Move the listener into the cutout to see how the editor represents missing data.
3. **Reflections** · Select the speaker and turn on **Paths**. The solid line is direct. Dashed lines show one bounce each. Choose **View 3D** to inspect the same horizontal result.

| Directional pair | L-shaped room |
|---|---|
| ![Two narrow beams aimed toward the centre](docs/assets/directional-coverage.webp) | ![Concave outline with a wall and a box](docs/assets/irregular-room.webp) |
| **Single-bounce paths** | **WebGL view** |
| ![One direct and four reflected paths](docs/assets/reflections.webp) | ![Coverage texture on the schematic 3D floor](docs/assets/visualization-3d.webp) |

[Mobile workspace](docs/assets/workspace-390.webp) · [Model and worked example](docs/acoustics/ACOUSTIC_MODEL.md)

## Working with a layout

- **Geometry** · Draw concave rooms, edit vertices, snap positions and add walls, boxes or columns. Import a local PNG or JPEG and calibrate its scale against a known distance.
- **Speakers** · Configure a reference level, azimuth, beam width and off-axis attenuation for up to 32 sources. Switch between free field, directional direct sound and first-order reflections.
- **Inspection** · Pan, zoom and change the colour scale. Compare listener readings with individual grid cells. The 2D editor remains available without WebGL.
- **Projects** · Undo and redo edits. Save named projects and a draft in IndexedDB. Use **Projects → Export JSON** to move work between browsers. Floor-plan images stay local. The API receives simulation inputs and, for paths, the selected source index and listener.
- **Resource limits** · Debounced requests, bounded history and raster sizes, a weighted computation limit and gateway admission control keep the workload bounded.

## Architecture

```mermaid
flowchart LR
  UI[Angular editor] <--> DB[(IndexedDB)]
  UI -->|HTTP and JSON| Node[Node.js gateway]
  Node -->|loopback| API[cpp-httplib]
  API --> Core[C++20 solver]
  Core -->|estimated field| API
  API --> Node
  Node --> UI
  UI --> Canvas[Canvas 2D]
  UI --> WebGL[Lazy WebGL view]
```

Strict TypeScript, Reactive Forms and Signals manage edits and derived display state. RxJS cancels obsolete subscriptions. The native library owns propagation, visibility and energy summation, so rotating a camera or moving a listener never requires reimplementing the model in the browser. The trade-off is transferring a numerical grid over HTTP. nlohmann/json handles request parsing and response metadata.

CMake builds the core and server, CTest exercises both, and GitHub Actions validates the multi-stage Docker image for the single-service Render setup. [Architecture and request diagrams](docs/architecture/SYSTEM_ARCHITECTURE.md) cover ownership, persistence and deployment.

## Acoustic model

For a source with hypothetical level $L_1$ at one metre and distance $d$ in metres, free-field propagation gives $L=L_1-20\log_{10}(\max(1,d))$. Independent contributions combine as $10\log_{10}(\sum_i 10^{L_i/10})$.

The **Reference room** has six cell centres and one 90 dB source. The closest sample reads 90.00 dB and the farthest reads 77.70 dB. Advanced modes apply a smooth angular loss, per-object insertion losses and optional first-order image sources. Listener readings interpolate the grid. A dash means unavailable data and zero remains a valid estimate.

**Educational use only.** The model omits calibration, phase, interference, diffraction and frequency response. The 3D scene illustrates a horizontal calculation. Do not use these estimates for safety decisions. Measured directivity, frequency bands and vertical propagation are possible future research.

## Local performance

Median latency on an AMD Ryzen 7 7735HS, GCC 15.2 Release, 41 samples after five warm-ups. The baseline uses the deployment source at 6091ee0. These local measurements exclude Render and browser latency.

| Workload | Before | Candidate |
|---|---:|---:|
| 160 × 96, two omnidirectional sources | 1.890 ms | 0.460 ms |
| 160 × 96, 32 sources | 13.989 ms | 1.181 ms |
| Concave room with first reflections | 31.086 ms | 27.543 ms |
| Serialize the two-source field | 1.096 ms | 0.599 ms |

[Benchmark methodology, raw results and variability](docs/engineering/PERFORMANCE.md) include control runs, p95, memory and numerical comparisons.

## Local development

Use CMake 3.20+, a C++20 toolchain with floating-point from_chars, a build tool such as Make, Node.js 24.15+ in the 24.x line and npm. See [Angular compatibility](https://angular.dev/reference/versions). The server build downloads two hash-checked headers, cpp-httplib 0.73.0 and nlohmann/json 3.12.0. See [dependency configuration](backend/cmake/HttpDependencies.cmake).

```bash
git clone https://github.com/Thiagof99/SoundField-Lab.git
cd SoundField-Lab
cmake -S backend -B build/debug -DCMAKE_BUILD_TYPE=Debug
cmake --build build/debug --parallel 1
ctest --test-dir build/debug -j 1 --output-on-failure
npm --prefix frontend ci
build/debug/soundfield_server
```

In another terminal at the repository root, start one Angular development server.

```bash
export NG_BUILD_MAX_WORKERS=1 VITEST_MAX_WORKERS=1 GOMAXPROCS=1
export NODE_OPTIONS=--max-old-space-size=1024
npm --prefix frontend start
```

Open [localhost](http://127.0.0.1:4200/). The development proxy forwards /api to 127.0.0.1:8080. If the editor reports an offline service, check `curl http://127.0.0.1:8080/api/v1/health`. For a large scene start at 80 × 48 and disable automatic calculation. Reuse a valid locked dependency installation and run expensive checks sequentially.

[Testing and Release builds](docs/engineering/TESTING.md) · [Docker, Render and rollback](docs/deployment/DEPLOYMENT.md) · [Performance walkthrough in Portuguese](docs/learning/PERFORMANCE_ENGINEERING.md)

## Author

© 2026 [Thiago Oliveira](https://github.com/Thiagof99)

SoundField Lab was developed with an AI-assisted workflow using OpenAI Codex for implementation, review, testing and documentation. The repository includes numerical references, reproducible benchmarks and engineering notes so readers can inspect the decisions and their limits.
