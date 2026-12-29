# Engineering log

Fill this in during development. Blank entries are intentional; do not invent evidence.

## Milestone / date

- Goal:
- What I implemented:
- What Codex proposed:
- What I examined or changed myself:
- Tests and commands actually run:
- Observed results:
- Issue discovered:
- How I detected it:
- Fix and verification:
- Architectural trade-off:
- What I can now explain independently:
- Commit or PR (optional):

## Benchmark record

- Machine / CPU and OS:
- Compiler and flags / build type:
- Grid size, source count and number of repetitions:
- Actual measurements (median, p95, units):
- Baseline vs changed version:
- Caveats:

## 2026-12-29 · Milestone 5B

- Recovered the clean 30d937d baseline. The older interaction script could read the previous Calculated state during debounce. Waiting for the corresponding request verified nine operations on the preexisting servers.
- Native WebGL and IndexedDB avoided new packages. C++ owns the extended calculation. Project state, camera and rendering lifetimes are separate.
- Hardware reported 6.6 GiB usable RAM, 4 GiB swap and 16 logical processors. The kernel log recorded a Chrome OOM kill at 09:01:37. The evidence cannot establish the cause of both reported freezes. No system changes or unrelated process termination.
- Used one build worker, one test worker and serial verification. Tested the built client against an isolated local API on 8097. User services on 8080 and 4200 were left running. An intermediate test read the calibration field before Angular rendered it. Waiting for rendering confirmed a calibrated width of 16 m.
- All six Debug CTest executables and 80 Angular tests passed. Production output included a 339.94 kB initial bundle and separate 7.59 kB 3D chunk. Browser checks covered polygon editing, rotation, wall, box, column, undo/redo, listener, project save/open, reflection mode, reference room, image calibration, one direct ray plus four reflected rays, textured WebGL, orbit/reset, 2D return, HTTP 502 recovery and 390 px viewport width. Chrome reported GPU stalls associated with ReadPixels during screenshot capture. No performance benchmark is claimed.
- Commands and bounds are in the root README. See the Portuguese walkthrough and recovery file for limitations.
