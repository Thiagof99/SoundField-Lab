# Backend review and API walkthrough

## Milestone 2F findings

The review covered the approved working tree, including the grid and validation files awaiting their first commit. I found no incorrect acoustic formula or grid indexing in the reviewed code.

| Area | Finding and decision |
|---|---|
| Acoustics | The one-metre floor precedes the logarithm. Contributions are converted to linear intensity ratios before summing. For valid input the largest sum is 32 × 10¹². The smallest individual contribution is at least 1 / 2,000,000 for a 0 dB source across the largest room. Both fit in a double. Output can be negative or exceed 120 dB. |
| Validation and sizes | Signed grid dimensions are checked before division, conversion or allocation. The per-axis bounds already imply the 65,536-cell cap. The explicit product guard can still protect a future change in axis limits. Source field errors precede duplicate detection, which checks at most 496 pairs. |
| Ownership | The request owns the sources, the acoustic span borrows them only during the call, and the result owns its cells. The nonempty path reserves once and appends in row-major order. The empty path constructs exactly the requested number of absent values. No per-cell source copies or intermediate receiver arrays are needed. |
| Error paths | Expected domain errors are variant values. A local vector cleans up during exception unwinding. Returning the named result into a variant permits a move. No references to a local result escape. |
| Headers and targets | Standalone header compilation checks include independence. The core has no HTTP includes, compile definitions or link dependencies. A server-disabled configuration skips the dependency file entirely. |
| Coverage gap | A uniform maximum grid cannot detect a transposed stride or a missing position-dependent contribution. The new spatial test checks both ends of a row transition, off-centre samples and extrema. |
| Source limits | Converting an unrestricted JSON array to a source vector could allocate unnecessary memory before validation. Both layers now use the same `max_sources` constant. The core remains authoritative for all callers. |
| Numeric conversion | An unchecked JSON-to-int conversion can truncate a fraction or wrap a large unsigned value. The adapter checks the stored numeric type and uses `std::in_range<int>`. A tiny nonzero exponent can round to zero in the JSON tree. The adapter therefore also checks the original numeric tokens with floating-point `from_chars`, skipping strings. This adds a bounded linear scan of the body. |

### Reproducing the independent spatial reference

[The large field test](../../backend/tests/coverage_test.cpp) samples a 768 × 320 m room with 256 columns and 160 rows. It includes sources at two cell centres and one between centres. The production code uses distance attenuation in dB followed by conversion back to linear units. For the independent check, eliminate that round trip algebraically. Compute each linear contribution as the reference intensity ratio divided by the squared distance with a floor of one. Find extrema across every cell in linear units, then convert selected values to dB.

The following standalone Python calculation uses decimal arithmetic. It is a derivation for review and adds no build or test dependency.

```python
from decimal import Decimal as D

sources = [(10**10, D("91.5"), 41), (10**9, D("580.5"), 221), (10**8, 355, 90)]
ratios = []
for row in range(160):
    for column in range(256):
        x, y = 3 * column + D("1.5"), 2 * row + 1
        ratios.append(sum(D(power) / max(1, (x - sx)**2 + (y - sy)**2)
                          for power, sx, sy in sources))

for i in [0, 255, 256, 20609, 28353, 40959,
          ratios.index(min(ratios)), ratios.index(max(ratios))]:
    print(i, divmod(i, 256), 10 * ratios[i].log10())
```

The minimum is **45.376177375117 dB** at row 0, column 255. The maximum is **100.000002204074 dB** at row 20, column 30. The test allows 10⁻⁹ dB of absolute error for these rounded constants. It retains the previous 32-source uniform case as a separate workload.

## Milestone 3 walkthrough

### Follow a request through the code

1. [main.cpp](../../backend/src/main.cpp) parses the optional port and checks that the entire argument is an integer in 1–65535. The host is fixed to IPv4 loopback.
2. [routes.cpp](../../backend/src/http/routes.cpp) configures one server before calling `listen`. HTTP pairs a request method, path, headers and optional body with a response status, headers and body. A GET reads server health. A POST submits the representation of a calculation request and receives the resulting field. Each request carries all of its inputs. No room or session persists between calls.
3. `server.Post(coverage_path, handle_coverage)` registers a function for matching requests. The health handler is a captureless lambda. The startup callback captures `[port]` by value, so it owns its copy. The pre-request hook checks the media type before body processing. The server enforces a 64 KiB limit on request bodies, including the JSON text and whitespace.
4. [json.cpp](../../backend/src/http/json.cpp) deserializes JSON into a temporary tree. The wire fields form the data transfer object (DTO). For example, `room.widthM` maps to `Room::width_m`, and flat source coordinates become a `Point`. The tree serves as the transport representation, so a second family of C++ DTO structs would duplicate these fields. Required fields use checked access. The grid requires integer tokens. JSON floats such as `3.0` are rejected even when the fraction is zero.
5. `calculate_coverage(parse_request(request.body))` keeps the temporary request alive for the entire call. The core receives a const reference and returns an owning variant. It validates physical and product rules, including whether the source coordinates fit the room and whether IDs repeat. Direct C++ callers get the same domain checks.
6. `std::get_if<ValidationError>(&outcome)` conditionally borrows the error. Otherwise the result serializer emits the six v1 fields. `nullable` maps a missing estimate to JSON null while preserving numerical zero. The array is reserved up front and moved into the response tree. This temporary tree and the serialized string cost additional memory proportional to the cell count. Streaming would complicate failure handling for little benefit at the current bounded size.

### Failure handling

The route returns 400 for malformed, mistyped, out-of-range or domain-invalid input. Only controlled descriptions enter the JSON error envelope. A media-type mismatch yields 415. cpp-httplib can reject a large payload before the route executes, so the server error handler supplies the 413 envelope. Unexpected handler exceptions become a generic 500. A throwing route exists only in [the integration test](../../backend/tests/http_test.cpp), which checks that its private exception message never reaches a client.

### Dependencies and concurrency

The [CMake configuration](../../backend/cmake/HttpDependencies.cmake) downloads two tagged headers with TLS verification and pinned SHA-256 digests. CMake interface targets carry their include directories. The cpp-httplib target also propagates the threading dependency and identical pool settings across translation units. Keeping these settings consistent matters because the library defines inline code in its header. An upstream archive through FetchContent would be useful if we needed compiled library targets or optional features. Vendoring headers would enable a first build offline at the cost of storing and maintaining their source in this repository.

The server uses four cpp-httplib worker threads. Separate requests can execute concurrently. Each calculation traverses its own grid sequentially. Requests, JSON trees, vectors and errors are local to one invocation. Route registration finishes before listening. No shared mutable calculation state needs a lock. The thread count bounds concurrent handlers, while the body limit applies individually to each request. This local demonstration does not provide production admission control.

### Test boundaries and future browser use

The core tests invoke functions directly, which isolates numeric and validation failures. The HTTP test binds an available loopback port and uses real HTTP requests. It checks routing, header handling, parsing, calculations, serialization and failure responses. The listener uses `std::jthread` with a stop callback. The server outlives the thread, and unwinding destroys the client before stopping and joining the listener. The CLI is checked separately with curl.

A future Angular service can POST the layout through `HttpClient` to the relative URL `/api/v1/coverage`. Model samples as `(number | null)[]` and extrema as `number | null`. A TypeScript response type alone cannot check network data at runtime. A development proxy can forward `/api/**` to the loopback backend. Different ports are different browser origins, and a cross-origin JSON POST normally requires a preflight. The proxy keeps browser calls same-origin without permissive CORS headers.

See the [cpp-httplib release](https://github.com/yhirose/cpp-httplib/releases/tag/v0.73.0), [JSON number handling](https://json.nlohmann.me/features/types/number_handling/), [CMake file downloads](https://cmake.org/cmake/help/latest/command/file.html#transfer), [Angular development proxy](https://angular.dev/tools/cli/serve#proxying-to-a-backend-server) and [MDN CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).
