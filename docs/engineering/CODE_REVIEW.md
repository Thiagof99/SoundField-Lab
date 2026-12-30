# Engineering review · deployment base 6091ee0

Independent source review for Milestone 6. The repository has a backend review and a 5B walkthrough but no 5B code review file. The review below separates confirmed behavior from residual risk. P0 means critical failure, P1 significant functionality or resource risk, P2 meaningful engineering issue, P3 minor polish. No confirmed P0.

| Priority and location | Evidence and impact | Remedy and verification | Status |
|---|---|---|---|
| P1 · project/workspace.ts, core/api/soundfield-api.ts | Project validation accepts extra fields. Spreading the imported environment or listener into an HTTP body can transmit unrelated local metadata. | Explicitly project allowed fields including nested points. Inspect both mock requests. | Fixed |
| P1 · project/project-bar.ts and workspace.ts | Save checks only editId after awaiting storage. Invalid form edits and unfinished drags do not record history yet, so a previous save can mark new edits clean. Two pending reads can also resolve in reverse order. | Track every mutation separately from history and reject obsolete reads. Test deferred storage. | Fixed |
| P1 · deploy/server.mjs | SIGTERM immediately closes all connections and kills C++, interrupting in-flight work. | Drain accepted requests before stopping child, retain deadline. Exercise local process shutdown. | Fixed |
| P2 · domain/propagation.cpp and acoustics.cpp | Rectangular free field evaluates hypot, log10 and pow for every source in every cell. JSON builds an additional tree of nullable cells. | Benchmark separately, compare full fields before accepting changes. | Measured and fixed |
| P2 · floor-plan.ts | Toggling Heatmap off discards the computed canvas. Undo of a listener edit resets the view and patches unchanged colour limits, invalidating the image. | Separate visibility from image dependency. Count raster writes and requests. | Measured and fixed |
| P2 · layout-form.ts and project.ts | UI accepts IDs beyond the project's 256-character limit, making a valid-looking layout impossible to save. | Match the local file bound at edit time. Test both sides. | Fixed |
| P3 · tests/environment_test.cpp | Prior GCC diagnostic around literal assignment. The vector owns two distinct strings and the literal cannot alias either. No warning with GCC 15.2 Release here. | Construct distinct fixtures before copying. Keep warnings enabled. | Fixed |

## What was checked

- The domain borrows one validated request, deletes the non-const rvalue constructor and keeps spans local. The coverage vector reserves the validated product. Empty grids of values use disengaged optionals. Geometry's 34 cuts cover both endpoints and 32 vertices, and 56 reflection slots cover all edges and interior walls. No iterators into growing vectors escape. Domain errors are values, transport exceptions are mapped to controlled messages. Independent requests share no mutable field state.
- Reviewed the one-metre floor, enabled flags, peak-relative energy scaling, wrapped bearing, proper crossings, tangencies, concave vertex intervals, image intersection, both reflection legs, masking, extrema and bilinear null weights. The 5B extension supersedes the original rectangular assumptions. The work score is an admission heuristic, especially for polygon visibility with many vertex hits.
- HTTP bounds the body, checks integer representation and scans valid numeric tokens for underflow. Thread pool settings are shared by translation units. Angular checks model, dimensions, extrema and finite cells. Coverage subscriptions cancel on edits and destruction. Path timers have effect cleanup. Form state, session state and view state have distinct lifetimes.
- Canvas uses CSS coordinates and a bounded backing store. Effects cancel frames, disconnect observers and close decoded bitmaps including late results. WebGL links and deletes shader handles, releases buffer, texture and program on teardown and requests context loss. Review alone cannot prove absence of GPU driver leaks.
- IndexedDB closes connections in finally. Rename uses add and delete together but reads the original in a prior transaction. Concurrent edits across tabs remain a possible race. Background replacement clears history. API JSON and projects have different size limits.
- Production copies selected artifacts into an unprivileged runtime. Static assets use a file map and extension allowlist. Gateway logs omit bodies. Four backend workers, three concurrent gateway calculations and a shared token bucket limit work. Health is separate from admission. Client cancellation cannot guarantee cancellation of a running native loop.

## Remaining hypotheses

Boundary decisions close to geometric tolerances may differ between JS editing and C++ validation. Very small valid room dimensions can lose precision in display coordinates. No reproducible leak, data race or general failure of WebGL was established from inspection. Real hardware, storage quota exhaustion and simultaneous tabs require independent testing.

## Visual and release follow-up

| Priority and location | Evidence and impact | Remedy and verification | Status |
|---|---|---|---|
| P2 · floor-plan/scene.ts | The point helper changed strokeStyle while drawing the reflection loop. Only the first dashed path was white. | Draw all lines with dark outlines, then draw all markers. Compare four bounces in the Reflections capture. | Fixed |
| P2 · app.html, floor-plan.scss | At 320 × 700 the initial map started at y=679. The first view offered very little working space. | Combine the header and project controls, group less common tools and check disclosure by keyboard or tap. The map now starts at y=467. | Fixed |
| P3 · render.ts, properties.scss | Downward handles covered speaker labels. Long select controls broke labels across lines. | Place badges above downward handles when space allows, shrink selects before their labels, test geometry and review Directional pair. | Fixed |
| P3 · floor-plan.ts | Cursor coordinates persisted after a project change. | Clear on pointer exit and camera reset, verify empty readout after switching examples. | Fixed |
| P3 · .vscode/settings.json | Absolute local CMake source path was machine-specific. | Use the workspace variable. Inspect the tracked file. | Fixed |

No project license was present on the inspected branch. The footer uses a plain 2026 attribution. No permissions were changed. Angular third-party notices are retained alongside the runtime files. The development-only browser harness uses an isolated local profile.

The previous backend review remains useful for ownership, numeric token checking, optional cells and bounded validation. Its notes on free-field conversion, response tree allocation and admission control describe earlier code. See [measurements](PERFORMANCE.md) and [testing](TESTING.md) for current evidence.
