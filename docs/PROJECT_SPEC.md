# SoundField Lab — project specification

## 1. Product goal

Help an event technician prototype speaker placement on a rectangular 2D floor plan and inspect an estimated relative sound field before making further design decisions.

The portfolio project exercises a C++ computation-heavy backend, a typed Angular frontend, 2D interaction, professional-audio concepts, and the full lifecycle from requirements to tests, CI, profiling, and delivery. It is independently designed. Avoid copying proprietary visual designs, names, or product features.

## 2. MVP user stories

- As a technician, I can set room width and depth in metres.
- I can add, select, reposition, edit, and remove omnidirectional sound sources in a top-down plan.
- I can set the hypothetical reference level of each source at one metre.
- I can calculate or recalculate an estimated coverage field.
- I can view a heatmap, a readable colour scale, source markers, a measurement point and minimum/maximum estimates.
- I can understand server errors and recover without losing the current layout.

The room is rectangular; sources and receiver points lie in the same horizontal 2D approximation. No real-time audio input, playback, device protocol, physical room reflections, phase, frequency dependence, calibrations, loudspeaker brands, or hardware control in the MVP.

## 3. Architecture

```text
Angular/TypeScript UI              C++ HTTP service
  editor state      HTTP/JSON       route + validation
  canvas/heatmap  ----------------> application service
  status/errors    <---------------- domain calculation
  API client                         tests / measurements
```

Proposed stack (confirm local versions before installing):
- C++20, GCC or Clang; CMake; CTest; a lightweight test framework if useful.
- cpp-httplib for a small HTTP transport and nlohmann/json for JSON, with pinned versions.
- Angular CLI, Angular standalone components, strict TypeScript, HttpClient, reusable components, Canvas 2D for dense heatmap rendering.
- Git, GitHub Actions for continuous integration, and optional container packaging later.

Keep dependency choices modest and reproducible. Prefer a same-origin deployment, or an Angular dev proxy to the local backend to avoid unnecessary permissive CORS. Bind local development services to loopback by default.

Suggested source tree (create only as needed):
```text
soundfield-lab/
├── AGENTS.md
├── README.md
├── docs/
├── backend/
│   ├── CMakeLists.txt
│   ├── include/soundfield/
│   ├── src/domain/
│   ├── src/http/
│   ├── src/main.cpp
│   └── tests/
├── frontend/
│   └── src/app/
│       ├── core/api/
│       ├── features/layout-editor/
│       ├── features/coverage/
│       └── shared/
└── .github/workflows/
```

## 4. Acoustic engine (educational approximation)

For each source at Euclidean distance r metres from a receiver:
```text
r_eff = max(r, 1 m)
L_i = L_ref_i - 20 * log10(r_eff / 1 m)
L_total = 10 * log10(sum_i(10^(L_i / 10)))
```

Interpret reference levels as hypothetical source levels measured/modelled at 1 m, not actual in-room measurements. The field is approximated in free space using spherical spreading, even though the planner is displayed in 2D. Incoherent intensity summation assumes independent sources; interference and phase are not modelled. The 1 m floor avoids singularities and deliberately does not model the near field. No sources should be represented as null, not negative infinity or fabricated silence at 0 dB.

Reference test cases (use tolerance, not exact equality):
- 90 dB at one metre gives 90 dB at one metre.
- 90 dB at two metres gives about 83.9794 dB.
- 90 dB at ten metres gives 70 dB.
- Two independent equal 90 dB contributions give about 93.0103 dB.
- A receiver colocated with one source is clamped to the one-metre level.
- Empty source list produces null values / no-data coverage.

Do not claim that the approximations are physical guarantees. An acoustic expert would need real device data, room response, frequency/phase, and calibration.

## 5. JSON API contract

Use metres and dB consistently; coordinate origin is the top-left corner of the plan, x goes right and y goes down. API v1 is an initial contract, not a final production interface.

- GET /api/v1/health: HTTP 200 with {"status":"ok"}
- POST /api/v1/coverage: HTTP 200 with a coverage result for valid input.

Example request:
```json
{
  "room": {"widthM": 20, "depthM": 12},
  "columns": 4,
  "rows": 3,
  "sources": [
    {"id": "speaker-1", "xM": 2, "yM": 3, "referenceLevelDb": 90}
  ]
}
```

Grid is sampled at cell centres: x=(col+0.5)*width/columns, y=(row+0.5)*depth/rows. Return row-major data, with exactly rows*columns elements. Example shape (values intentionally illustrative, not calculated):
```json
{
  "columns": 2,
  "rows": 2,
  "valuesDb": [86.2, 81.4, 84.1, 80.0],
  "minDb": 80.0,
  "maxDb": 86.2,
  "model": "free-field-incoherent-v1"
}
```
For no sources, valuesDb contains nulls and both statistics are null. Invalid input: HTTP 400 with a stable shape such as {"error":{"code":"INVALID_INPUT","message":"Source coordinates must be inside the room."}}. Malformed JSON and missing required fields also return 400. Unanticipated internal failures use a generic server error without stack traces.

Practical MVP bounds (project design decisions, not standards): room dimensions finite and in (0,1000] m; rows and columns integers in [1,256]; at most 65,536 cells; at most 32 sources; id nonempty and unique; coordinates finite and within room; reference level finite in [0,120] dB. Do not encode empty/unavailable data as 0 dB.

The UI should not rely on broad CORS, and should debounce or require explicit recalculation to avoid repeated expensive work. If asynchronous requests overlap, discard stale results or cancel pending client subscriptions. Never interpolate untrusted API strings into DOM HTML.

## 6. UI concept

Design an original engineering dashboard:
- Left: room size and source list, add/remove and editable positions/levels.
- Centre: scalable plan with grid, source markers and a colour-coded field.
- Right or bottom: legend with units, selected measurement point, and min/max.
- Visible status: unsaved changes, calculating, success, invalid input or network error.
- Keep labels readable and do not rely on colour alone. Provide keyboard-accessible input editing even if drag-and-drop is supported.
- Use a deterministic colour scale with explicit dB bounds; a constant scale between recalculations is preferred for valid comparisons. Show no-data differently from low dB. Canvas scales to device pixel ratio and its labels are backed by accessible HTML.

## 7. Test and quality plan

Backend: pure function tests; room/source/grid validation; empty/multiple sources; grid indexing and cell centres; HTTP contract tests including malformed JSON and bounds; deterministic output; compiler warnings. Run AddressSanitizer and UndefinedBehaviorSanitizer in a separate supported debug build if possible.

Frontend: component/service tests, mock valid/invalid API responses, form validation, mapping heatmap row-major data to coordinates, stale request handling, no-data and loading state. Add at least one end-to-end happy path if time allows.

Profiling: benchmark representative grids and source counts with a reproducible runner. Record CPU/compiler/build type, dataset, repetitions and measured median/p95 latency; compare before/after numerical changes with an equivalent workload. Do not invent performance figures. Optimization is a stretch task, not a required speed claim.

Delivery: document local build/run/test commands derived from the generated project; CI runs build and tests on each pull request. If packaging in Docker, pin compatible base images and avoid unnecessary root/runtime privileges. Local demonstration is sufficient for the portfolio.

## 8. Milestones

1. Toolchain, Git, repository, CMake skeleton and one passing backend test.
2. Pure C++ engine plus validation and deterministic math tests.
3. HTTP service, JSON contract, integration checks.
4. Angular shell and typed client; room/source inputs and list.
5. Interactive plan, heatmap, legend, errors, integration; demonstrate the complete MVP.
6. CI, performance measurement, README, short demo and honest engineering notes.
7. Stretch: a deterministic coverage recommendation, directivity approximation, saved layouts, or deployment container. Choose only one after the MVP.

## 9. Optional intelligent feature

Use the calculated field to identify low-coverage sampled cells under a user-selected reference threshold, then present a transparent candidate suggestion (e.g., move or add a hypothetical source). Label the heuristic and evaluate whether it improves the chosen coverage metric, without implying physical accuracy. This is not generative AI. If a real AI feature is explored later, define a measurable baseline, evaluate correctness, avoid disclosing private data, and explicitly approve any paid service.

## 10. Milestone 5B extension

This extension supersedes the rectangular-only assumptions in sections 2–5. The original request shape, response fields and limits still work. The simulation is horizontal. Optional WebGL geometry is schematic.

### HTTP

POST to `/api/v1/coverage` with JSON. Additional speaker fields are optional. Defaults are `azimuth: 0`, `beam: 360`, `offAxis: 24`, `enabled: true`. Angles are clockwise degrees from +X, with input azimuth between −36000 and 36000. Beam is 1–360 degrees and off-axis cap is 0–60 dB. Disabled sources are silent in all modes.

```json
{
  "room":{"widthM":20,"depthM":12},"columns":80,"rows":48,
  "sources":[{"id":"A","xM":4,"yM":2,"referenceLevelDb":90,"azimuth":90,"beam":75,"offAxis":24,"enabled":true}],
  "environment":{
    "mode":"reflections","boundaryLoss":6,
    "polygon":[{"x":0,"y":0},{"x":20,"y":0},{"x":20,"y":6},{"x":12,"y":6},{"x":12,"y":12},{"x":0,"y":12}],
    "surfaces":[{"kind":"wall","a":{"x":9,"y":2},"b":{"x":9,"y":5},"material":"Wood","loss":9,"reflection":8,"reflect":true}]
  }
}
```

Omit `environment` for the original mode. If present, provide the four fields shown. The enclosing rectangle defines the sample grid. An empty polygon means a rectangular room. A custom outline contains 3–32 ordered vertices without repeating the first. Up to 24 interior surfaces share the same representation. Endpoints define a wall, opposite corners define a box, and the centre and a rim point define a column. Use at least 1 mm edges and nonzero area. The client sends numeric losses in [0,60] dB. Material names are UI metadata. The backend uses the numbers supplied. Every preset is illustrative.

| Mode | Response model | Behavior |
|---|---|---|
| free | free-field-incoherent-v1 | Omnidirectional direct sound without insertion losses |
| direct | direct-v1 | Directional direct sound with per-object insertion loss |
| reflections | reflections-v1 | Direct plus one bounce per valid reflecting surface |

In every mode a provided outline constrains visibility. Exterior cells, solid footprints including their edges and receivers with no valid path return null. Extrema skip these entries and are both null if all cells are unavailable. Zero is a valid reading. Obstacles transmit with insertion loss in advanced modes. A tangent, collinear path or wall endpoint touch has zero insertion loss. A ray traversing a box pays once per leg. Each separate wall crossing is counted. Room corners and grazing reflections are excluded. Coincident reflection points are counted once.

The optional `POST /api/v1/paths` accepts the same request plus top-level `listener` (an x/y point) and zero-based integer `sourceIndex`. It returns e.g. `{"direct":true,"bounces":[{"x":2,"y":0}]}` without allocating a grid. Every bounce connects the selected source to the listener. The same request validation and 64 KiB limit apply.

The cost guard rejects requests exceeding 12,000,000 weighted units with HTTP 400. Units equal columns × rows × number of sources × (1 + 3 × polygon vertices + objects) × (1 + 2 × candidate mirrors). Candidate count is zero outside reflection mode. A rectangular room has zero explicit polygon vertices and four boundary mirrors. All activities remain sequential within each request.

### Local file contract

Version 1 project JSON contains `version`, `name`, `layout`, `environment`, `listener`, `preferences` and `background`. See [project.ts](../frontend/src/app/project/project.ts). The API receives only layout and simulation data for coverage. JSON files and imported PNG/JPEG images are each limited to 5 MiB. Images have an 8,000,000-pixel input cap, 8192 maximum edge and 1536-pixel working edge. Only the downsampled image is embedded. Viewport, history, calculated grids and GPU buffers are transient. No cloud storage or external rendering service is involved.
