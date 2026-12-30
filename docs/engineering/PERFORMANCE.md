# Performance engineering

Measurements here come from one local Ubuntu 26.04 x86-64 environment reporting an AMD Ryzen 7 7735HS and 16 logical CPUs. GCC 15.2, CMake 4.2.3, Release, C++20, -O3 -DNDEBUG, normal floating-point semantics. One build worker, one benchmark process, sequential requests. No traffic was generated against Render for profiling.

## Reproduce

From the repository root with a loopback socket available, run

```bash
cmake -S backend -B build/bench -DCMAKE_BUILD_TYPE=Release -DSOUNDFIELD_BUILD_BENCHMARKS=ON
cmake --build build/bench --parallel 1
ctest --test-dir build/bench -j 1 --output-on-failure
mkdir -p build/fields
/usr/bin/time -f 'peak RSS %M KiB' build/bench/soundfield_benchmark build/fields > build/results.csv
```

GNU time is optional. Omit the existing output directory argument to skip field dumps. The benchmark target is off by default, requires the HTTP target and is separate from CTest. For a baseline use the same [runner](../../backend/benchmarks/benchmark.cpp) and CMake benchmark block with the source at 6091ee0 in a separate directory. Use separate build and dump directories. Compare unrounded results with `python3 tools/compare-fields.py build/base-fields build/fields` (Python 3.10+).

## Method and observations

The runner checks the same validation rules as the application. Five warm-up batches precede 41 measured batches per case. The steady clock measures each batch, then elapsed microseconds are divided by batch size. The reference uses 1,000 calls per batch, parsing uses 100, others use one. Median is sorted observation 21 and nearest-rank p95 is observation 39. Min, max, size, mode, sources, objects and polygon counts appear in the CSV. A reported checksum consumes grid minima, parsed counts or response lengths including warm-ups. Byte counts can change with numeric formatting.

[Before](before.csv) and [after](after.csv) include optional dumps outside the timed sections. Times below are milliseconds per call. These samples characterize local latency. Throughput and worst-case bounds require separate experiments.

| Scenario | Median before | Median after | p95 before | p95 after |
|---|---:|---:|---:|---:|
| reference | 0.00049 | 0.000265 | 0.000496 | 0.000271 |
| small | 0.470073 | 0.115107 | 0.476977 | 0.27158 |
| hall | 1.890422 | 0.459583 | 1.905581 | 0.465535 |
| dense | 4.946294 | 1.666261 | 5.095625 | 1.685648 |
| sources8 | 5.644818 | 0.596641 | 5.671087 | 0.608133 |
| sources16 | 7.200771 | 0.884953 | 7.302513 | 0.889822 |
| sources32 | 13.989047 | 1.181079 | 14.159257 | 1.193533 |
| direct | 1.619723 | 2.44325 | 1.652185 | 2.461135 |
| directional | 2.473938 | 3.637985 | 2.526077 | 3.83198 |
| objects | 2.784502 | 2.723738 | 2.815772 | 4.100074 |
| concave | 3.711755 | 3.623358 | 3.750938 | 3.730089 |
| reflected | 31.085775 | 27.542952 | 31.315286 | 30.067194 |
| parse | 0.002506 | 0.002629 | 0.002585 | 0.002887 |
| serialize | 1.095909 | 0.599146 | 1.119995 | 0.614685 |
| http | 44.160444 | 42.820338 | 44.958484 | 43.793245 |
| http nodelay | 2.855175 | 1.678604 | 3.583524 | 2.647815 |

The hall has two 90 dB sources at (5, 2) and (15, 2) in a 20 × 12 m room sampled at 160 × 96. Small uses 80 × 48. Dense uses 256 × 256 with one source. The 8/16/32 cases alternate the source columns with rows spaced 0.5 m apart. Direct switches kernels. Directional narrows both beams. Objects adds a wall and a box, concave adds six vertices, reflected adds six boundary mirrors and one reflective wall. These cumulative fixtures isolate major features without instrumenting inner loops. Adjacent rows cannot be subtracted to obtain exact per-function costs, since masking also changes the number of paths.

### Check for variation

The first directional comparison was slower despite little change to that path. We rebuilt the baseline sources separately with the same runner and ran back-to-back controls without file output. [Control baseline](control-reference-build.csv) and [control candidate](control-release.csv) gave 1.601 → 1.599 ms for direct and 2.376 → 2.400 ms for directional. The first slowdown did not reproduce consistently. No speedup is claimed for those modes. Hall measured 1.892 → 0.302 ms, 32 sources 13.774 → 0.770 ms and reflections 30.512 → 26.764 ms. CPU frequency, scheduling and cache state were uncontrolled. Hardware cycle counters were unsupported in the perf probe. Valgrind was unavailable.

### Changes retained

1. **Rectangular free field.** Prepare one reference intensity per enabled speaker. Divide by squared distance floored at one and use one logarithm per receiver. This removes per-pair hypot, logarithm and exponentiation. An isolated trial gave a 0.312 ms hall median and 10,932 KiB process peak. Keep peak-relative accumulation for lossy paths. Their much larger dynamic range makes a direct substitution unsafe.
2. **Response construction.** Serialize the small metadata object with nlohmann/json and append numeric cells with locale-independent std::to_chars, writing null explicitly. This removes a full array of JSON nodes and reserves the destination. Isolated median 0.565 ms versus 1.137 ms immediately before the change, process peak 7,932 KiB. Tests parse mixed null, zero, fractional and very small values.
3. **First-order reflections.** Cache image positions and mirror axes once. At most 56 × 32 two-double points, plus vector overhead. The intersection, visibility, pattern and losses remain receiver-dependent. Isolated median 27.594 ms versus 31.579 ms immediately prior, peak 8,000 KiB. A second-source trace with the first muted checks indexing.
4. **Presentation.** The colour raster depends on field and scale. Hiding it no longer evicts it. Undoing listener motion preserves the camera. In [Chrome automation](../../tools/browser-check.cjs), initial load, zoom, grid and heat toggles, listener movement and undo used three putImageData calls before and one after. No extra coverage POST in either run. A scale change adds one raster write without a grid request. WebGL switches share the field. This counts work, without estimating FPS or GPU memory.

The complete benchmark with dumps peaked at **11,088 → 8,240 KiB** according to GNU time. The controls without dumps peaked at 9,584 → 7,972 KiB. These are whole-process high-water marks, including the loopback client and server. They cannot isolate a single allocation or predict container RSS. All twelve dumps agreed on shape, model and null masks. Maximum absolute difference including extrema was **2.84 × 10⁻¹⁴ dB** against a 10⁻⁹ dB limit. No observed difference in the reflection fixture.

### HTTP and rejected changes

The loopback test posts the hall JSON through cpp-httplib with persistent connections, reads the full response and checks status. The default test socket showed a roughly 40 ms delay. A second client with TCP_NODELAY reduced the median even on the original code. The experiment isolates client socket behavior without proving the kernel mechanism. Both series remain in the data. The latter still has an outlier above 42 ms in the final sample. Neither includes the gateway, TLS, browser parsing, rendering or cold starts.

The solver remains sequential per request. The bounded problem did not warrant worker coordination, SIMD, a spatial index or an additional GPU implementation. No fast-math or lossy decimal truncation was used. Reflection visibility remains the largest measured native cost. A future profile should separate polygon tests from angular loss and intersection work before adding more caches.
