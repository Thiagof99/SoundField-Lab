# System architecture

SoundField Lab keeps the model in a portable C++20 library. The browser handles local projects, input, interpolation and rendering. The HTTP boundary costs a round trip and a grid of JSON numbers, but keeps geometry and propagation under a single test suite for both views.

## Frontend ownership

```mermaid
flowchart TD
  App --> ProjectBar
  App --> LayoutEditor
  App --> Properties
  App --> FloorPlan
  App --> CoverageResults
  ProjectBar <--> Workspace
  LayoutEditor -->|Reactive Forms| Workspace
  Properties --> Tools
  FloorPlan --> Tools
  Tools --> Workspace
  Workspace -->|signals| App
  App -->|coverage| SoundfieldApi
  FloorPlan -->|paths| SoundfieldApi
  FloorPlan --> Canvas
  FloorPlan -->|deferred| WebGL
```

[Workspace](../../frontend/src/app/project/workspace.ts) owns the typed form, project metadata and bounded undo history. A gesture can raise several changes yet records one history entry. The acoustic revision invalidates results. A separate edit counter protects saves, including partially edited invalid forms. Session changes invalidate asynchronous image loads. View resets are separate so listener undo keeps the camera.

[App](../../frontend/src/app/app.ts) owns network status and the last successful result. The last grid is dimmed after an edit and hidden if the room dimensions change. An invalid form prevents a new request. The listener omits stale estimates. Reactive Forms support keyboard edits while the pointer tools update the same controls.

[FloorPlan](../../frontend/src/app/features/floor-plan/floor-plan.ts) computes a colour raster from immutable results and scale limits. Canvas uses CSS pixels for input and device pixels for its backing store. The lazy [WebGL renderer](../../frontend/src/app/features/view3d/renderer.ts) uses the same raster and workspace geometry. Camera changes schedule a frame without re-uploading the floor texture. Shader, buffer and texture lifetimes follow the 3D component. A failed context returns to the editable plan.

## Request lifecycle

```mermaid
sequenceDiagram
    participant User
    participant App as Angular
    participant Proxy as Same-origin proxy
    participant API as C++ HTTP
    participant Core as Domain
    User->>App: Move speaker
    App->>App: Cancel stale subscription, debounce 350 ms
    App->>Proxy: POST /api/v1/coverage
    Proxy->>API: Forward bounded JSON
    API->>Core: Parse request and call calculate_coverage
    Core->>Core: Validate, prepare sources, sample
    Core-->>API: CoverageResult or ValidationError
    API-->>Proxy: JSON response
    Proxy-->>App: Field or error envelope
    App->>App: Check model, size, cells and extrema
    User->>App: Move listener
    App->>App: Interpolate the existing grid
    opt Selected speaker and Paths enabled in 2D
      App->>Proxy: POST /api/v1/paths after 220 ms
      Proxy->>API: Request one source and listener
      API-->>Proxy: Direct flag and bounce points
      Proxy-->>App: Draw overlay
    end
```

Explicit Calculate bypasses the coverage timer. RxJS switchMap and takeUntil release obsolete subscriptions. An already running C++ loop may finish even after the browser disconnects. The server keeps no project session.

## Domain and calculation

```mermaid
flowchart LR
  HTTP[routes.cpp] --> JSON[json.cpp]
  JSON --> Request[CoverageRequest]
  Request --> Validation[validation.cpp]
  Validation -->|valid| Coverage[coverage.cpp]
  Coverage --> P[Propagation]
  Validation -->|paths| P
  P --> G[geometry.cpp]
  P --> A[acoustics.cpp]
  P --> Result[CoverageResult or Trace]
  Validation -->|invalid| Error[ValidationError]
```

The [core](../../backend/src/domain/) has no HTTP dependency. Requests own vectors and strings. A Propagation instance borrows a validated, immutable request during calculation and owns prepared values. Coverage reserves the bounded output once and returns it by value inside a variant. Workers handle independent requests. Each grid remains sequential.

```mermaid
flowchart TD
  Input[Validated scene] --> Prep[Prepare intensities or images]
  Prep --> Cell[Visit cell centre in row-major order]
  Cell --> Mask{Open floor?}
  Mask -->|no| Null[Append null]
  Mask -->|yes| Direct[Visible direct paths]
  Direct --> Mirrors[Optional single-bounce paths]
  Mirrors --> Sum{Energy available?}
  Sum -->|no| Null
  Sum -->|yes| Level[Convert sum to dB and update extrema]
  Null --> Next{More cells?}
  Level --> Next
  Next -->|yes| Cell
  Next -->|no| Response[Return field]
```

## Persistence

```mermaid
flowchart LR
  File[Project JSON v1] --> Parse[parseProject]
  DB[(IndexedDB)] --> Parse
  Parse --> Workspace
  Image[PNG or JPEG] --> Decode[Bound dimensions and downsample]
  Decode --> Workspace
  Workspace --> Snapshot[Validated snapshot]
  Snapshot -->|Save or draft| DB
  Snapshot -->|Export| File
  Workspace -->|acoustic fields only| API
```

[Storage](../../frontend/src/app/project/storage.ts) keeps named projects and one debounced draft under separate keys in the browser origin. History, grids, camera and GPU resources stay transient. Replacing a background clears history. Project and image imports each have a 5 MiB limit. The image decoder checks dimensions before decoding, limits input to 8 megapixels and 8192 pixels per edge and bounds the working edge at 1536 pixels. Export before clearing browser data or changing origin.

See [deployment topology](../deployment/DEPLOYMENT.md) for the production boundary.
