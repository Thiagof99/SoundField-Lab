# Verification guide

Use the prerequisites in [local development](../../README.md#local-development). Run from the repository root. On Linux check available memory with `free -h` and `swapon --show`. Stop only your own development processes when freeing ports. Run one expensive command at a time. Node's heap ceiling does not cap total process memory.

## Native checks

```bash
for mode in Debug Release; do
  cmake -S backend -B "build/$mode" -DCMAKE_BUILD_TYPE="$mode" -DBUILD_TESTING=ON
  cmake --build "build/$mode" --parallel 1
  ctest --test-dir "build/$mode" -j 1 --output-on-failure --no-tests=error
done
```

Six executables cover smoke, point acoustics, input boundaries, grids, geometry and a real loopback HTTP server. A sandbox denying local sockets can fail only the HTTP suite. The first server-enabled configure needs HTTPS for two headers. CMake reuses verified matching files under the build directory's _deps. With `-DSOUNDFIELD_BUILD_SERVER=OFF` the core and five tests work without HTTP dependencies.

For GCC on Linux, use a separate instrumented tree. Leak detection may require permission to inspect the running process.

```bash
cmake -S backend -B build/san -DCMAKE_BUILD_TYPE=Debug \
  "-DCMAKE_CXX_FLAGS=-fsanitize=address,undefined -fno-omit-frame-pointer -fno-sanitize-recover=all" \
  -DCMAKE_CXX_FLAGS_DEBUG=-g1
cmake --build build/san --parallel 1
ASAN_OPTIONS=detect_leaks=1 ctest --test-dir build/san -j 1 --output-on-failure
```

See [benchmarks](PERFORMANCE.md) for a separate, uninstrumented Release run.

## Client and documentation

```bash
export NG_BUILD_MAX_WORKERS=1 VITEST_MAX_WORKERS=1 GOMAXPROCS=1
export NODE_OPTIONS=--max-old-space-size=1024
npm --prefix frontend run format:check
npm --prefix frontend test
npm --prefix frontend run build -- --configuration production
python3 tools/check-docs.py
git diff --check
```

Use npm ci inside frontend for a clean installation or changed dependencies. The v1 reader, built-in scenes and IndexedDB schema are unchanged from 6091ee0. The unit suite exercises explicit null handling, response validation and cancellation, project v1 parsing, dirty state during saves, history, marker layout, viewport transforms, image limits and GPU initialization failure. The documentation checker verifies relative Markdown links and headings. Network checks are separate.

## Local production integration without Docker

After the Release and Angular builds above, use a dedicated empty directory under build. The gateway expects the executable and public directory in its working directory. These POSIX commands link existing outputs without copying dependencies.

```bash
mkdir -p build/runtime
ln -sfn ../Release/soundfield_server build/runtime/soundfield_server
ln -sfn ../../frontend/dist/soundfield-lab/browser build/runtime/public
node deploy/gateway-test.mjs build/runtime
(cd build/runtime && PORT=12000 node ../../deploy/server.mjs --local)
```

The first Node command starts and stops its own gateway. It checks three admitted requests, a fourth returning 429, independent health and graceful shutdown. Reserve ports 8080 and 12000. If a port reports EADDRINUSE, inspect listening sockets and TIME_WAIT with ss on Linux. Wait for previously closed connections to expire before reusing a native server port for Node. Keep the second command running while executing the next checks in another terminal.

```bash
node deploy/smoke.mjs http://127.0.0.1:12000
```

The optional [browser check](../../tools/browser-check.cjs) uses one Chrome instance, a temporary profile and software WebGL. It uses playwright-core 1.66.1 from a separate local tool directory. If absent, install only there with `npm install --prefix build/browser-check --no-audit --no-fund playwright-core@1.66.1`. Set CHROME to the local Chrome executable if the default path differs. Run only against the local test build.

```bash
NODE_PATH="$PWD/build/browser-check/node_modules" node tools/browser-check.cjs build/screens
```

Stop the local gateway with Ctrl+C. See [container checks](../deployment/DEPLOYMENT.md) for the actual image test.

## Release candidate evidence

- Local Debug, Release and combined ASan/UBSan with leak detection each passed 6/6. GCC 15.2 reported no build warnings. Angular passed 90 tests across five files and Prettier passed. Production output reported 348.02 kB initially plus a lazy 7.62 kB view3d chunk.
- Native HTTP and the local production gateway returned the six reference levels with 77.70–90.00 dB extrema. Smoke covered health, static boundaries, 400/413/415, reflections and paths. The local admission and shutdown test passed. This environment lacked Docker. The candidate image and hosted CI still require validation. The Angular development proxy also passed root, health and a complete reference request.
- Chrome checked 1920 × 1080, 1440 × 900, 1366 × 768, 1280 × 720, 1024 × 768, 768 × 1024, 390 × 844 and 320 × 700. Document widths matched all viewports. The 1280 × 720 map moved from y=372–847 to y=289–685. At 390 px the map moved from y=644–874 to y=467–697. The 1024 px toolbar uses More tools to avoid crowding.
- Checked native dialogs and Escape dismissal, labels and visible focus, narrow toolbar disclosure, listener input, drag, touch, project save/open and JSON round trip, four bounces, three 3D switches with orbit and reset, and forced WebGL failure at DPR 3. The backing ratio stayed at or below 2. An earlier remote failure could not be attributed to application code. Real mobile devices, other engines, hardware GPU behavior, assistive technology and an accessibility conformance audit remain outside these checks.
