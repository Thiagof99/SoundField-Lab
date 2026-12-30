# Learning Angular with SoundField Lab

> This walkthrough records the milestone 4 implementation. Milestone 5 added the interactive plan, changed the default scene and introduced debounced recalculation. See the [current controls](../../README.md#local-development). Select **6 × 2 m example** for the original reference layout.

The planner keeps two things separate. The **form** holds what you are editing. The **result** records what the C++ engine calculated for a particular submission. To see why that distinction matters, run the [two terminals in the README](../../README.md#local-development), add a second source and look at the source counts. The editor says two while the old result still says one. Choose **Calculate coverage** to bring them back into agreement.

## Reading map

All paths in this map start in [frontend/](../../frontend/).

| File or directory | Responsibility |
|---|---|
| `angular.json`, `package.json`, `package-lock.json`, `tsconfig*.json` | Select builders, scripts, reproducible packages and compiler checks |
| `src/index.html`, `src/main.ts`, `src/app/app.config.ts` | Host the root element, start Angular and register application providers |
| `src/app/app.ts`, `app.html` and `app.scss` | Own the editing session, coordinate requests and arrange the page |
| `src/app/core/api/` and `src/proxy.conf.json` | Define the wire contract, check responses and route local HTTP traffic |
| `src/app/features/layout-editor/` | Build the typed form, validate fields and handle source controls |
| `src/app/features/coverage/` | Display one successful result and manage its preview window |
| `src/app/shared/icon.ts`, `public/wave.svg` and `src/styles.scss` | Provide the icons, brand mark, shared colours and base styles |
| `*.spec.ts` next to the code | Exercise the service, form rules and integrated page |

## 1. Starting the application

The browser loads the page containing `<app-root>`. The application builder uses [main.ts](../../frontend/src/main.ts) as its entry point.

```ts
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
```

Angular builds an application injector from [app.config.ts](../../frontend/src/app/app.config.ts), creates `App` and renders its template into the matching element. Bootstrap returns a Promise. A failure to start belongs in that final `catch`. A refused coverage request happens later and has a separate, user-visible recovery path.

This is client-side rendering. The C++ executable can keep serving only its JSON API. The Angular development server supplies the page, scripts and styles. The production builder generates static files, so serving them later requires no Angular rendering process.

## 2. Standalone components and NgModules

Open [app.ts](../../frontend/src/app/app.ts) and examine its decorator.

```ts
imports: [ReactiveFormsModule, Icon, LayoutEditor, CoverageResults],
```

Each standalone component declares what its own template uses. `CoverageResults` imports `DecimalPipe` for the number formatter. `LayoutEditor` imports `ReactiveFormsModule` for directives such as `[formControl]`. Imports in the parent do not automatically make these features available in a child's template.

Older Angular code often uses an NgModule to group declarations, exports and imports. A standalone component can still consume an NgModule such as `ReactiveFormsModule`. For this one-screen application, local imports make it easy to find a template's dependencies. There is no application module or router to trace.

## 3. TypeScript contracts and runtime checks

[contracts.ts](../../frontend/src/app/core/api/contracts.ts) describes the [v1 API](../PROJECT_SPEC.md#5-json-api-contract). `Room` and `SoundSource` compose a `CoverageRequest`. `HealthResponse` narrows status to `'ok'` and `ApiError` models the nested error envelope. The response keeps the backend's units and row-major representation.

```ts
export interface CoverageResponse {
  columns: number;
  rows: number;
  valuesDb: (number | null)[];
  minDb: number | null;
  maxDb: number | null;
  model: 'free-field-incoherent-v1';
}
```

The parentheses allow each array entry to be absent. The array itself must always exist. With strict TypeScript and Angular template checking, accessing the wrong property or using a possibly null reading where a number is required is a compile-time error.

Unlike a C++ object created by a constructor, a TypeScript interface has no runtime representation. A call to `http.get<HealthResponse>()` would ask the compiler to trust an assertion about the network. Our service requests `unknown` and uses a type predicate.

```ts
export function isHealth(value: unknown): value is HealthResponse {
  return record(value) && value['status'] === 'ok';
}
```

The boolean check runs in the browser. The predicate after the parameter list tells TypeScript how to narrow the type on success. A predicate can itself contain a bug, which is why the service tests send deliberately inconsistent JSON.

`isCoverage` checks the model, the submitted dimensions and the exact sample count. With zero sources it requires all samples and both extrema to be null. Otherwise each sample must be finite and the reported extrema must equal entries selected from that array. Exact equality works here because the server serializes the same numbers in both places. A future API that rounds summary values separately would need a revised contract. This scan takes linear time and constant auxiliary space. It checks data consistency without computing sound levels.

## 4. Dependency injection

`provideHttpClient()` in the application configuration registers the HTTP infrastructure. In [soundfield-api.ts](../../frontend/src/app/core/api/soundfield-api.ts), `private readonly http = inject(HttpClient)` resolves that dependency. In turn `App` resolves `inject(SoundfieldApi)`. Angular supplies these objects through its injector during construction.

This is similar to giving a C++ consumer a reference to an implementation chosen at composition time. Angular also manages the provider's lifetime. Calling `inject` in an arbitrary click handler would lack the normal construction-time injection context. The editor obtains `Injector` once and passes it explicitly when scheduling work from an event handler.

## 5. The service boundary

`@Injectable({ providedIn: 'root' })` makes one `SoundfieldApi` available across this application. The service owns URLs, timeouts, decoding and failure classification. It holds no form, current selection or previous result. That keeps the current editing session local to `App` and allows tests to exercise HTTP without rendering the page.

A helpful boundary question is who knows the meaning of `/api/v1/coverage`. Only the service needs that route. The form knows which inputs make a valid request. The results component needs only successful data and the submitted source count.

## 6. HttpClient and HTTP Observables

```ts
coverage(request: CoverageRequest): Observable<CoverageResponse> {
  return this.http.post<unknown>('/api/v1/coverage', request, { timeout: 15000 }).pipe(
    map((value) => {
      if (!isCoverage(value, request)) throw new Error('Invalid coverage response');
      return value;
    }),
    catchError(handleFailure),
  );
}
```

`HttpClient` serializes the plain request object as JSON. Its default response handling parses JSON before our check runs. The timeout is 15 seconds for coverage and 5 seconds for health. The returned HTTP Observable is cold. Constructing it describes work, subscribing starts the request, and subscribing twice would make two independent requests. The page subscribes in one place and lets the template read shared state.

## 7. Observables and Promises

A Promise settles once. That fits bootstrapping and the single response assertions in the service tests. `firstValueFrom(api.health())` subscribes immediately, resolves on the first emission and releases the subscription. There is no built-in Promise unsubscribe operation.

An Observable describes values over time and provides a subscription you can cancel. An individual HTTP body usually arrives once, but the user can submit many times, edit during a request or leave the page. Composing those events in RxJS gives explicit cancellation rules. `Subject<CoverageRequest>` is a live event source. Its subscribers receive future submissions and it keeps no history of previous requests.

## 8. Reading the RxJS pipeline

Follow a submission through `this.calculations` in [App](../../frontend/src/app/app.ts). The inner pipeline is the lifetime of one calculation.

```ts
return this.api.coverage(request).pipe(
  takeUntil(this.form.valueChanges),
  map((coverage) => ({ coverage, revision, sourceCount: request.sources.length })),
  catchError((failure: ApiFailure) => this.report(failure)),
  finalize(() => this.loading.set(false)),
);
```

| Operator | Effect on the page |
|---|---|
| Outer `switchMap` | Unsubscribes from the previous calculation when a new submission arrives. Loading begins inside the new callback, after the previous cleanup. |
| `takeUntil` | Ends a request on the first edit, even when no newer submission follows. A calculation also supersedes any outstanding health check. |
| `map` | Pairs the response with the revision and source count captured when the request started. |
| `catchError` | Reports one failure and returns `EMPTY`, which completes this inner operation without emitting a result. The outer submission stream remains usable. |
| `finalize` | Clears the loading state on success, failure and cancellation. |
| `takeUntilDestroyed` | Releases the composed subscription when Angular destroys the component. |

Catching only outside `switchMap` and then returning `EMPTY` would finish the entire submission stream on the first error. A later click could appear to do nothing. A test sends a rejected response, a malformed success and a valid response in sequence to guard against this mistake.

## 9. Signals and computed state

A signal exposes a current value. Read `this.last()`, replace it with `this.last.set(result)`, or derive a new revision from the old one with `this.revision.update((n) => n + 1)`. A computed signal tracks its dependencies and caches the result until one changes.

```ts
protected readonly stale = computed(() => {
  const result = this.last();
  return result !== null && result.revision !== this.revision();
});
```

For example, a successful calculation at revision 0 becomes stale when an edit advances the revision to 1. Even editing back to the original value leaves the indication in place. This conservative rule avoids a deep comparison on every keystroke. A successful calculation records the current revision again. Reset restores the example inputs and counts as an edit.

## 10. When to use Signals and when to use RxJS

Ask whether the consumer needs a **current value** or the **order of events**. The template wants to know if the button should be disabled now. The request pipeline needs to know whether an edit happened after submission. Signals suit the first question and streams suit the second.

```ts
private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
protected readonly invalid = computed(() => this.status() !== 'VALID');
```

`toSignal` subscribes once and supplies the form's existing status before the first change. Keeping the conversion in a field avoids creating subscriptions while evaluating a template. The form remains the single owner of the editable values.

## 11. Reactive Forms and dynamic sources

[layout-form.ts](../../frontend/src/app/features/layout-editor/layout-form.ts) builds the control tree in TypeScript. A `FormControl` represents one field, a `FormGroup` gives controls fixed names and a `FormArray` holds a changing number of source groups.

```ts
columns: numeric(example.columns, 1, 256, true),
rows: numeric(example.rows, 1, 256, true),
sources: new FormArray(example.sources.map(sourceGroup), Validators.maxLength(MAX_SOURCES)),
```

`LayoutForm = ReturnType<typeof buildControls>` derives the type from the factory. Adding a field changes the inferred structure for every consumer. IDs use non-nullable string controls and a required validator. Clearing a number input produces `null`, so `numeric` builds `FormControl<number | null>`. That temporary editing state has a different meaning from a null reading returned by the backend.

| Input | Rule and location |
|---|---|
| Width and depth | Finite, strictly positive and at most 1,000 m. `Number.MIN_VALUE` is the smallest positive representable number in JavaScript. |
| Grid | `Number.isInteger` and 1 through 256 on both axes imply at most 65,536 cells. A fractional count fails before submission. |
| Source list | Zero through 32 groups. Both the Add button and the array validator enforce the upper limit. |
| ID | Required and unique using exact string equality, consistent with C++. Adding a group searches for an unused `source-N`. |
| Coordinates | Finite, nonnegative and within the current room, including its edges. X increases rightward and Y downward. |
| Reference level | Finite and between 0 and 120 dB, inclusive. Calculated levels may be negative. |

A coordinate can become invalid even when its input never changed. Shrink a 6 m room to 0.5 m and the default source at X = 1 m is outside. A root validator calls `sourceIssues(form, index)` whenever the room or any source changes. The template uses the same function to point to the affected fields. Duplicate detection compares each source with its peers. At 32 sources the simple quadratic check is bounded, and there is no separate ID index to synchronize.

`requestFrom` returns `null` for an invalid form. For valid input it uses `getRawValue()` and builds a fresh request. TypeScript cannot infer from `form.valid` that all numeric fields passed required validation. The `!` assertions are therefore confined to this mapping step. They disappear at runtime. Their safety depends on keeping those controls enabled and required. If fields later become optional or disabled, revisit the mapping and its tests.

## 12. Component lifetime and focus

`App` constructs its form and subscriptions before calling `checkConnection()`. The first successful health check starts a calculation only if the example is untouched and there is no prior result. A user who starts typing during the check keeps control over submission. No DOM access is needed for this setup.

[LayoutEditor](../../frontend/src/app/features/layout-editor/layout-editor.ts) does need the DOM after adding or removing a group. Angular first has to render the updated `@for` loop. `afterNextRender` waits for that point. The `viewChildren` query then yields the current ID inputs, so focus can move to the newly added field, a remaining neighbour or the Add button when the list is empty. The native quick-guide dialog handles keyboard dismissal. Component destruction ends the subscriptions described in section 17.

## 13. Property and event binding

Read the [editor template](../../frontend/src/app/features/layout-editor/layout-editor.html) as a conversation between controls and the browser.

```html
<button
  #addButton
  type="button"
  class="add"
  (click)="add()"
  [disabled]="sources().length >= maxSources"
>
  <app-icon name="plus" />Add source
</button>
```

Brackets bind the actual boolean DOM property. Parentheses listen for an event and evaluate a component method. `type="button"` prevents an accidental form submission. The parent handles `(ngSubmit)="calculate()"`, so keyboard submission and the Calculate button use the same path. `[formControl]` connects a DOM input and a typed control in both directions. Each field uses a matching label and conditionally sets `aria-describedby` to its error message. Angular treats `{{ error() }}` as text.

## 14. Communication between parent and children

[app.html](../../frontend/src/app/app.html) passes a typed form to the editor and a calculated snapshot to the result display.

```html
<app-layout-editor [form]="form" />
```

```html
<app-coverage-results
  [coverage]="snapshot.coverage"
  [sourceCount]="snapshot.sourceCount"
/>
```

`input.required<LayoutForm>()` lets the compiler check that the parent supplies a form. The input signal is read-only, but the shared form object is intentionally mutable. The child uses `push` and `removeAt` on its array. The parent receives the resulting form events. A separate event carrying a second copy of the layout would create two representations to keep synchronized.

The result child only reads the supplied data. It needs a separate source count because v1 omits it from the response. The parent captured it at submission time. If a future child needs to request an action without sharing a form, a typed `output()` event would make that responsibility explicit.

## 15. Change detection, precision and bounded rendering

Angular 22 runs this app without Zone.js. A template read of a signal registers a dependency. Updating the signal or handling a bound event tells Angular to schedule work. The default OnPush strategy helps Angular skip unchanged components. The editor explicitly selects `ChangeDetectionStrategy.Eager` because resetting the parent's mutable form can preserve the same input reference. On the next check the editor also refreshes its source list and cross-field messages. A regression test verifies that resetting removes errors and reuses the original input.

[CoverageResults](../../frontend/src/app/features/coverage/coverage-results.ts) owns writable page offsets. Each `linkedSignal({ source: this.coverage, computation: () => 0 })` resets when the parent supplies a new result. Computed arrays give at most six row indices and four column indices.

```html
@let value = result.valuesDb[row * result.columns + col];
<td>{{ value === null ? '—' : (value | number: '1.2-2') }}</td>
```

The row stride is the **full** grid width. On a 256-column grid the second page in both directions starts at zero-based row 6, column 4, or index 1,540. The test fills each cell with its index divided by 1,000 and expects `1.54` there. Using the four-column preview width would read index 28.

The table tracks visible slots by `$index` so the same DOM cells display new numbers on page changes. Source inputs track their form group identity instead, keeping each control associated with its source after removal. Both choices have regression coverage. The full result takes space proportional to the cell count, but only 24 data cells are rendered at once.

The number pipe formats two decimal places for display. A minimum of about 77.6955 appears as 77.70 while the response retains its original precision. `value === null` preserves zero and negative readings. A truthiness check would incorrectly hide a valid 0 dB result.

## 16. Error handling and recovery

| Observation | UI behavior |
|---|---|
| Invalid form | Field messages explain the issue and calculation is blocked. |
| Structured HTTP error, including a server error | Show the backend message, retain the form and result, and mark the service reachable. Reachability and calculation success are separate. |
| Network failure, timeout or unstructured proxy 5xx | Show offline guidance and offer a health recheck. An unstructured 5xx is a practical proxy heuristic with several possible causes. |
| Invalid successful response | Show a compatibility error and discard the untrusted payload. |
| Zero sources | Accept the successful result, explain missing readings and display dashes. |

The header reports the latest observed connection state. There is no polling. Retry checks connectivity. After editing, the user still chooses when to calculate. The server remains authoritative, including its 64 KiB request limit. An exceptionally long ID can pass local field checks and trigger a structured HTTP 413, which the same error path handles.

## 17. Subscription cleanup and stale work

Finite HTTP requests normally complete, while `form.valueChanges` and the submission subjects can live throughout the session. The outer subscriptions use `takeUntilDestroyed()` after the flattening operators so destruction tears down the active inner request too. `toSignal` also cleans up with the owning injection context.

Try the cancellation test in [app.spec.ts](../../frontend/src/app/app.spec.ts). It starts a request for 90 dB, edits the field to 91 while the request is pending and verifies `pending.cancelled`. The previous 90 dB result stays visible with a warning. Only a new successful request switches the maximum to 91.00. Unsubscribing prevents a late response from updating this page. It cannot guarantee that C++ stops work already underway.

## 18. The development proxy and CORS

An origin includes scheme, host and port. The dev server on port 4200 and the API on port 8080 therefore have different origins. Calling port 8080 directly from a browser would require appropriate cross-origin response headers, and a JSON POST would normally trigger a preflight.

[angular.json](../../frontend/angular.json) registers [proxy.conf.json](../../frontend/src/proxy.conf.json) for `ng serve`.

```json
{
  "/api/**": { "target": "http://127.0.0.1:8080" }
}
```

The browser sends relative API requests to its own origin. The dev server forwards them to C++ on loopback and passes responses back. The wildcard covers nested paths including `/api/v1/health`. Restart the dev server after changing the proxy. A production build contains no dev proxy, so a future same-origin host would need an equivalent forwarding rule.

## 19. Angular unit and component tests

Run `npm test` in `frontend/`. The Angular CLI unit-test builder runs Vitest with jsdom. There are three useful levels of isolation.

1. [layout-form.spec.ts](../../frontend/src/app/features/layout-editor/layout-form.spec.ts) creates controls directly. It exercises inclusive edges, invalid numbers, source counts and cross-field changes without a browser or HTTP.
2. [soundfield-api.spec.ts](../../frontend/src/app/core/api/soundfield-api.spec.ts) uses a real service with a controlled HTTP backend. It checks method, URL, request body, shape validation, nulls, negative values and failures.
3. [app.spec.ts](../../frontend/src/app/app.spec.ts) mounts the actual component tree, dispatches input events and inspects the DOM. It covers loading, keyboard focus, validation messages, snapshot consistency, recovery, cancellation, pagination and destruction.

Register the real HTTP providers first. The testing providers then replace the transport. The following lines come from the service test setup and health test.

```ts
TestBed.configureTestingModule({
  providers: [provideHttpClient(), provideHttpClientTesting()],
});
http = TestBed.inject(HttpTestingController);
api = TestBed.inject(SoundfieldApi);
```

```ts
const result = firstValueFrom(api.health());
http.expectOne({ method: 'GET', url: '/api/v1/health' }).flush({ status: 'ok' });
await expect(result).resolves.toEqual({ status: 'ok' });
```

Subscribe before looking for the request. Awaiting the result before `flush` would leave the test waiting for an answer it has yet to supply. `flush` can also provide an HTTP error status. `error(new ProgressEvent('error'))` simulates a transport failure. `http.verify()` after each test catches unmatched requests.

In component tests `fixture.detectChanges()` synchronizes the rendered view with the test action. `await fixture.whenStable()` lets scheduled work such as keyboard focus finish. A simulated DOM cannot verify real CSS layout, socket access or proxy routing. Those checks need a browser and both processes.

## 20. Trace a real submission through C++ and back

1. In a browser's Network panel, reload the planner. Find the GET to `/api/v1/health` and inspect `{"status":"ok"}`. The initial POST follows for the untouched example.
2. Inspect the POST payload. It contains the 6 m by 2 m room, three columns, two rows and `main` at (1, 0.5) with a 90 dB reference. Room dimensions and coordinates can be fractional. The grid controls require integers, which the JSON serializer writes as integer literals for this range.
3. The dev proxy forwards the request. [routes.cpp](../../backend/src/http/routes.cpp) registers the endpoint and calls `calculate_coverage(parse_request(request.body))`. [json.cpp](../../backend/src/http/json.cpp) checks transport types and representable ranges. [validation.cpp](../../backend/src/domain/validation.cpp) checks the domain constraints independently of the client.
4. [coverage.cpp](../../backend/src/domain/coverage.cpp) calculates the grid. The route inspects the outcome and serializes a result or an error. A successful response includes the model, dimensions, six samples and extrema. A missing C++ optional becomes JSON `null`.
5. The Angular service checks that response. The root stores it together with the submitted count and revision. The results component reads element `1 * 3 + 2` for the bottom-right cell, which displays 77.70 dB. All acoustics stay in C++.

### Exercises for a code review

- Stop only the C++ process, change the row count and calculate. Observe the preserved inputs and stale grid. Restart the service and recheck connectivity. Predict whether a POST should appear before you click Calculate again.
- Remove every source and submit. Compare the Network response and the dashes. Add a source with a 0 dB reference at the first cell centre. Inspect the difference between a valid zero and missing data.
- Set the grid to 256 × 256. Move one page down and right and inspect the table in developer tools. Verify the header labels, the 24 data cells and the unchanged network request count.

## How the design can grow

Keep the boundaries tied to specific needs. If several screens share a layout, move orchestration from `App` to a feature-scoped injectable service and give each editing session its own lifetime. Use routing and lazy feature loading when distinct workflows appear. Consider a store only when shared transitions, history or debugging across many consumers justify its cost.

If multiple clients start drifting from the C++ contract, a versioned schema and generated DTOs could reduce duplicated declarations. Keep runtime guards or schema validation for untrusted responses, and run contract examples against the actual server in CI. Shared error reporting can move into an interceptor when multiple services have the same transport rules. Keep field-level guidance in the editor.

For a larger team, add repeatable browser checks against the built application, accessibility checks, keyboard tests and a second browser engine. Introduce localization when units, messages or number formats vary by locale. Measure rendering and response validation before adding workers or virtualization. Any future visualization should consume the same unrounded snapshot as the table.

## Official references

- [Angular version compatibility](https://angular.dev/reference/versions) and [Angular CLI project creation](https://angular.dev/cli/new) explain toolchain selection. [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci) describes clean installation from the lockfile.
- [Typed forms](https://angular.dev/guide/forms/typed-forms), [signals](https://angular.dev/guide/signals) and [linked signals](https://angular.dev/guide/signals/linked-signal) explain the state primitives.
- [Component configuration](https://angular.dev/guide/components/advanced-configuration) and [component lifecycle](https://angular.dev/guide/components/lifecycle) describe change detection and render callbacks.
- [Making HTTP requests](https://angular.dev/guide/http/making-requests) and [the CLI development server](https://angular.dev/tools/cli/serve) cover HTTP behavior and proxy matching.
- [Angular testing](https://angular.dev/guide/testing) and [HTTP testing](https://angular.dev/guide/http/testing) describe the test builder, fixtures and HTTP controller.
