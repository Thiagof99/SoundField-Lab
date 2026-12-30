# HTTP API v1

Use the same origin as the application. Development uses the Angular proxy or the loopback server directly. All calculations are stateless. Send UTF-8 JSON with Content-Type application/json. The body limit is 65,536 bytes including whitespace. Unknown properties are ignored by the native adapter. Local project JSON uses a separate format.

## GET /api/v1/health

```bash
base=http://127.0.0.1:8080
curl -fsS "$base/api/v1/health"
```

HTTP 200 returns `{"status":"ok"}`. The gateway also accepts HEAD. Health reaches the native service.

## POST /api/v1/coverage

```bash
curl -fsS "$base/api/v1/coverage" -H 'Content-Type: application/json' -d '{
  "room":{"widthM":6,"depthM":2},"columns":3,"rows":2,
  "sources":[{"id":"main","xM":1,"yM":0.5,"referenceLevelDb":90}]
}'
```

HTTP 200 returns the following reference field.

```json
{"columns":3,"rows":2,"minDb":77.69551078621726,"maxDb":90,
 "model":"free-field-incoherent-v1",
 "valuesDb":[90,83.97940008672037,77.95880017344075,90,83.01029995663981,77.69551078621726]}
```

The array contains exactly rows × columns samples in row-major order. No path, outside the outline, inside a solid or no active sources yields null. If no cells have data both extrema are null. See the [model](../acoustics/ACOUSTIC_MODEL.md) for interpolation and loss rules.

| Required field | Meaning and inclusive bounds unless indicated |
|---|---|
| room.widthM, room.depthM | Metres, greater than zero through 1000 |
| columns, rows | JSON integer tokens 1–256 each, at most 65,536 cells |
| sources | Array of 0–32 objects |
| sources[].id | Unique nonempty string. The project editor has a separate 256-character bound |
| xM, yM on each source | Metres from top left, within room and outline, outside solids |
| referenceLevelDb | Hypothetical dB at one metre, 0–120 |

All numeric fields must be finite and representable. Optional source properties are azimuth in clockwise degrees from +X (−36000 to 36000, default 0), beam (1–360°, default 360), offAxis (0–60 dB, default 24) and enabled (boolean, default true).

### Optional environment

When present, provide all four properties. Points use numeric x and y in metres.

```json
{
  "mode":"reflections",
  "boundaryLoss":6,
  "polygon":[{"x":0,"y":0},{"x":6,"y":0},{"x":6,"y":2},{"x":0,"y":2}],
  "surfaces":[{"kind":"wall","a":{"x":3,"y":0.2},"b":{"x":3,"y":1.8},
               "loss":9,"reflection":8,"reflect":true}]
}
```

| Mode | Returned model | Calculation |
|---|---|---|
| free or omitted environment | free-field-incoherent-v1 | Omnidirectional direct |
| direct | direct-v1 | Pattern and insertion losses |
| reflections | reflections-v1 | Direct plus first-order paths |

- Polygon is empty for a rectangle or contains 3–32 ordered vertices. Use a simple outline with nonzero area, no repeated closing vertex and at least 1 mm between consecutive vertices.
- Use 0–24 surfaces entirely inside the outline. Points a and b define endpoints for wall, opposite corners for box or centre and rim for column. Minimum length, radius and box side are 1 mm. Loss, reflection and boundaryLoss are numbers from 0 to 60 dB. The reflect flag is required and enables mirrors on walls only. Material labels are optional metadata.
- Both POST routes enforce $C R S (1+3V+O)(1+2M) \le 12{,}000{,}000$. Count all sources $S$, explicit vertices $V$ and surfaces $O$. Mirrors $M$ are zero outside reflections mode. Otherwise count boundary edges (four for an implicit rectangle) plus reflective interior walls.

## POST /api/v1/paths

Add listener and sourceIndex to the coverage body. The index is a zero-based integer in the source array. Listener coordinates must lie in the enclosing rectangle. Tracing returns geometric paths for that source without generating a grid.

```bash
curl -fsS "$base/api/v1/paths" -H 'Content-Type: application/json' -d '{
  "room":{"widthM":4,"depthM":4},"columns":1,"rows":1,
  "sources":[{"id":"A","xM":2,"yM":2,"referenceLevelDb":90}],
  "environment":{"mode":"reflections","boundaryLoss":6,"polygon":[],"surfaces":[]},
  "listener":{"x":2,"y":2},"sourceIndex":0
}'
```

HTTP 200 returns one point per accepted bounce, at most 56. A disabled source or masked listener returns false and an empty list.

```json
{"direct":true,"bounces":[{"x":2,"y":0},{"x":4,"y":2},{"x":2,"y":4},{"x":0,"y":2}]}
```

## Failures

```bash
curl -i "$base/api/v1/coverage" -H 'Content-Type: application/json' -d '{'
```

HTTP 400 returns `{"error":{"code":"INVALID_INPUT","message":"Malformed JSON."}}`.

| HTTP | Native code or gateway behavior |
|---|---|
| 400 | INVALID_INPUT for invalid JSON, type, domain or budget |
| 404 | NOT_FOUND or unknown gateway route |
| 405 | Gateway rejects unsupported methods |
| 413 | PAYLOAD_TOO_LARGE |
| 415 | UNSUPPORTED_MEDIA_TYPE |
| 429 | Gateway admission limit, Retry-After 1 second |
| 500 | INTERNAL_ERROR without private details |
| 502 | Upstream unavailable or timed out |

Gateway-generated errors use the same envelope with codes such as GATEWAY_413. Native responses pass through. The gateway admits three simultaneous calculations with a shared burst of 16 and eight tokens per second. See [deployment](../deployment/DEPLOYMENT.md).
