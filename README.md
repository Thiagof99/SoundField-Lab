# SoundField Lab

SoundField Lab is an educational 2D sound coverage planner. The Angular editor sends room and source settings to a C++20 HTTP service. The C++ library estimates a horizontal coverage grid. The editor displays the same results on a 2D canvas, in a numerical table and on a WebGL floor.

These are **estimated relative levels**. The original mode assumes independent omnidirectional sources, spherical spreading and a one-metre minimum distance. Advanced modes add directional patterns, insertion losses and optional first-order reflections. All modes omit phase, interference, diffraction, frequency response and calibration. Do not use the estimates for safety assessments or professional acoustic predictions.

## Try it in one minute

1. Open **Projects → Directional pair**. Drag the gold handle of a selected speaker and compare the coverage before and after rotation.
2. Open **L-shaped room**. Move the listener across the map to explore the readings.
3. Choose **Reflections**, select a speaker and enable **Paths**. Compare the direct route with the single-bounce paths.
4. Open **View 3D** to inspect the same horizontal grid. Wall heights in this view are illustrative.

For installation and public hosting, see the [deployment guide](deploy/README.md). Imported floor plans stay in your browser. Room and speaker parameters are sent to the calculation service. Use the built-in examples for public demonstrations.

## Milestone 5B workspace

Start with **Projects** and select **Standard hall**, **Reference room**, **Directional pair**, **L-shaped room** or **Reflections**. The project name is editable. Save and restore projects in this browser, or import and export version 1 JSON. The draft is separate from named projects. Browser storage belongs to the current origin. Export important work before clearing site data or changing origin.

- Use the wheel or pinch to zoom. Drag with **Pan**, the middle button or Space. **Fit / reset** restores the view.
- Choose **Room**, click corners and close the polygon. Enter the enclosing dimensions first. Select vertices or use **Room outline & objects** to edit coordinates, insert vertices, set snapping or return to a rectangle. Walls and boxes need two points. For columns select the centre and a point on the rim.
- Select an object to edit its properties. Select a speaker to rotate the gold handle, choose dispersion, mute or edit the angle. Select **Direct** to apply direction and losses. **Paths** requests the selected speaker's direct and reflected routes to the listener. Solid objects and exterior samples have no estimated level.
- **Reference image** accepts local PNG/JPEG. Click two reference points, enter the distance in metres and apply the scale. Use **Image** to reposition, then lock the background. Import turns off the heatmap for tracing. Turn it back on for comparison.
- **View 3D** loads native WebGL on demand. Drag to orbit, Shift-drag to pan and scroll to zoom. Wall heights are schematic. **Back to 2D** returns to editing. Both views share one horizontal calculation.
- Undo and redo use Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y outside text controls. Replacing the background asset resets history. Use **Save a copy** before a substantial revision.

### Running with limited RAM

Use the existing dependency installation when valid. Only a fresh checkout or a changed lockfile needs `cd frontend && npm ci`. Run one command at a time from the repository root, with any development servers you control stopped for the builds. Check `free -h` and `swapon --show` first.

```bash
export NG_BUILD_MAX_WORKERS=1 VITEST_MAX_WORKERS=1 GOMAXPROCS=1
export NODE_OPTIONS=--max-old-space-size=512
cmake -S backend -B build -DCMAKE_BUILD_TYPE=Debug -DSOUNDFIELD_BUILD_SERVER=ON -DBUILD_TESTING=ON
cmake --build build --parallel 1
ctest --test-dir build --output-on-failure --no-tests=error -j 1
npm --prefix frontend test
npm --prefix frontend run build
```

Start `build/soundfield_server` and in another terminal run `NG_BUILD_MAX_WORKERS=1 GOMAXPROCS=1 npm --prefix frontend start`. Visit http://127.0.0.1:4200/. Restart an older backend after rebuilding. Keep one dev server and one browser tab open. For complex layouts, start at 80 × 48 with **Automatic calculation** off. A Node heap limit alone cannot bound total system memory.

The existing package lock is unchanged. Angular supplies the editor, RxJS coordinates requests, and the browser supplies IndexedDB, Canvas, image decoding and WebGL. See the [Portuguese implementation guide](docs/MILESTONE_5B_WALKTHROUGH.md) and [extended API](docs/PROJECT_SPEC.md#10-milestone-5b-extension).

## Build and test on Linux

Run commands from the repository root. The verified toolchain was GCC 15.2, GNU Make 4.4.1, CMake and CTest 4.2.3, and curl 8.18. The project requires CMake 3.20 or newer and a C++20 toolchain with floating-point `std::from_chars`.

```bash
cmake -S backend -B build -DCMAKE_BUILD_TYPE=Debug -DSOUNDFIELD_BUILD_SERVER=ON -DBUILD_TESTING=ON
cmake --build build --parallel 1
ctest --test-dir build --output-on-failure --no-tests=error
```

For an optimized build use a separate directory.

```bash
cmake -S backend -B build/release -DCMAKE_BUILD_TYPE=Release -DSOUNDFIELD_BUILD_SERVER=ON -DBUILD_TESTING=ON
cmake --build build/release --parallel 1
ctest --test-dir build/release --output-on-failure --no-tests=error
```

The standalone tests cover the toolchain, point acoustics, domain validation, coverage and HTTP. The HTTP test starts its own server on an available loopback port and joins its listener on exit. It needs permission to bind local sockets. The local service uses port 8080 by default.

### Dependencies and offline builds

The first server-enabled configuration for each build tree downloads [cpp-httplib v0.73.0](https://github.com/yhirose/cpp-httplib/tree/v0.73.0) and [nlohmann/json v3.12.0](https://github.com/nlohmann/json/tree/v3.12.0). Both are MIT-licensed, single-header releases. [HttpDependencies.cmake](backend/cmake/HttpDependencies.cmake) verifies SHA-256 hashes over the downloaded files, uses the build tree's `_deps/` directory and reuses matching headers. No system installation is needed. The downloads require HTTPS access to `raw.githubusercontent.com`.

To work offline with the core library alone, disable the server. This skips the entire HTTP dependency configuration. Set `BUILD_TESTING=ON` to include the four non-HTTP tests.

```bash
cmake -S backend -B build/offline-core -DCMAKE_BUILD_TYPE=Release -DSOUNDFIELD_BUILD_SERVER=OFF -DBUILD_TESTING=OFF
cmake --build build/offline-core --parallel 1
ar t build/offline-core/libsoundfield_core.a
```

### Sanitizers

On a supported GCC/Linux environment, use a separate Debug build. LeakSanitizer needs permission to inspect the test process.

```bash
cmake -S backend -B build/sanitized -DCMAKE_BUILD_TYPE=Debug -DSOUNDFIELD_BUILD_SERVER=ON -DBUILD_TESTING=ON \
  "-DCMAKE_CXX_FLAGS=-fsanitize=address,undefined -fno-omit-frame-pointer -fno-sanitize-recover=all" \
  -DCMAKE_CXX_FLAGS_DEBUG=-g1
cmake --build build/sanitized --parallel 1
ctest --test-dir build/sanitized --output-on-failure --no-tests=error
```

## Run the local service

```bash
build/soundfield_server
```

The process listens on `127.0.0.1:8080`. Stop it with Ctrl+C. To change the port, use `build/soundfield_server --port 8090` and adjust the URLs below. The listener stays on IPv4 loopback. Four worker threads can handle separate connections while each individual calculation stays sequential.

## Run the Angular planner and C++ service together

Use Node.js 24.21.0 and npm 11.19.0 to match the verified environment, or check the [Angular compatibility table](https://angular.dev/reference/versions) for other supported Node versions. The [frontend package](frontend/package.json) pins Angular 22.3.4 and CLI 22.3.2. The npm scripts use the local CLI.

**Terminal 1** — After the Debug build above, start the backend from the repository root and leave it running.

```bash
build/soundfield_server
```

**Terminal 2** — From the repository root, install the locked dependencies and start the development server. Repeat `npm ci` after lockfile changes or for a clean install.

```bash
cd frontend
npm ci
npm start
```

Open [the planner](http://127.0.0.1:4200/). The 20 × 12 m demo automatically calculates a 160 × 96 grid with two speakers. If the backend starts late, use the connection button to recheck it. Stop each server with Ctrl+C in its terminal.

- Drag a speaker, edit the sidebar or choose **Place speaker** and tap inside the room. Valid edits recalculate after 350 ms of inactivity. **Calculate coverage** submits immediately. A dimmed field represents the previous layout.
- Click the plan or drag the listener to read a bilinearly interpolated estimate from the grid. The default listener at (10, 8) reads approximately 75.16 dB. The outermost samples extend to the walls.
- **Min dB** and **Max dB** adjust the colour scale. The listener and the collapsible **Cell levels** table retain the original data. A dash indicates missing data.
- **6 × 2 m example** loads the reference grid with a 77.70 dB minimum and 90.00 dB maximum. **Reset demo** restores the two-speaker scene.

The [development proxy](frontend/src/proxy.conf.json) forwards `/api/**` to `http://127.0.0.1:8080`. If you change the backend port, update the proxy target and restart `npm start`.

### Frontend tests and production build

Run these commands from the repository root after installing the dependencies. The Vitest suite uses jsdom and Angular's HTTP testing backend. Neither server needs to be running.

```bash
cd frontend
npm test
npm run build
```

The production build writes static assets to `frontend/dist/soundfield-lab/browser/`. The development proxy runs only with `ng serve`. The production container serves these assets and forwards same-origin API requests to the C++ service.

## Exercise the API with curl

Run these examples in another terminal. The `-i` flag shows the status and headers. The `--data` option sends a POST request.

### Health

```bash
curl -sS -i http://127.0.0.1:8080/api/v1/health
```

Expect HTTP 200 and `{"status":"ok"}`.

### Calculate an estimated field

```bash
curl -sS -i http://127.0.0.1:8080/api/v1/coverage \
  -H 'Content-Type: application/json' \
  --data '{"room":{"widthM":6,"depthM":2},"columns":3,"rows":2,"sources":[{"id":"main","xM":1,"yM":0.5,"referenceLevelDb":90}]}'
```

Expect HTTP 200 with model `free-field-incoherent-v1`. Read `valuesDb` from left to right, then top to bottom. For this 3 × 2 grid the estimated minimum is about 77.6955 dB and the maximum is 90 dB.

### Empty room

```bash
curl -sS -i http://127.0.0.1:8080/api/v1/coverage \
  -H 'Content-Type: application/json' \
  --data '{"room":{"widthM":6,"depthM":2},"columns":3,"rows":2,"sources":[]}'
```

Expect HTTP 200, six `null` samples, and `null` for both `minDb` and `maxDb`. A numerical zero remains a valid estimate.

### Invalid grid

```bash
curl -sS -i http://127.0.0.1:8080/api/v1/coverage \
  -H 'Content-Type: application/json' \
  --data '{"room":{"widthM":6,"depthM":2},"columns":0,"rows":2,"sources":[]}'
```

Expect HTTP 400 with a structured error.

```json
{"error":{"code":"INVALID_INPUT","message":"Use 1 to 256 columns and rows with at most 65536 cells."}}
```

### Unsupported media type

```bash
curl -sS -i http://127.0.0.1:8080/api/v1/coverage \
  -H 'Content-Type: text/plain' --data '{}'
```

Expect HTTP 415. Send `application/json` for coverage. An optional charset parameter is accepted.

### Request limits and errors

Use JSON integer literals from 1 through 256 for `columns` and `rows`. Decimal and exponent forms are rejected for these two fields. The room dimensions must be finite and in (0, 1000] metres. Supply zero to 32 sources with unique nonempty IDs, coordinates in the room including its edges and finite reference levels from 0 through 120 dB. See the [v1 contract](docs/PROJECT_SPEC.md#5-json-api-contract).

| Status | Error code | Meaning |
|---|---|---|
| 400 | `INVALID_INPUT` | Malformed JSON, missing or mistyped fields, out-of-range numbers or invalid domain data |
| 404 | `NOT_FOUND` | Unknown route |
| 413 | `PAYLOAD_TOO_LARGE` | Body exceeds 64 KiB (65,536 bytes) |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Missing or unsupported Content-Type for coverage |
| 500 | `INTERNAL_ERROR` | Unexpected server failure with a generic client message |

## Project documents

- [Frontend walkthrough and learning exercises](docs/FRONTEND_WALKTHROUGH.md)
- [Engineering review and API decisions](docs/BACKEND_REVIEW.md)
- [Project specification](docs/PROJECT_SPEC.md)
- [Engineering conventions](AGENTS.md)
- [Learning exercises](docs/CODEX_PLAYBOOK.md)
- [Engineering log](docs/ENGINEERING_LOG.md)
