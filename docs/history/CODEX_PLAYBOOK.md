# Codex playbook — from scaffold to technical demonstration

Run Codex from the repository root. Use English prompts to practise technical communication. For each milestone, inspect the plan, approve only relevant changes, run or witness tests, inspect the diff, and commit manually if satisfied. Use `/plan`, `/diff`, `/review`, `/status`, and `/model` as available in your installed client.

## 1. First prompt: inspect and scaffold

Start with planning, not file creation:

> Read AGENTS.md and docs/PROJECT_SPEC.md. Inspect the local Linux toolchain and current repository. Propose a minimal milestone-1 implementation with C++20, CMake and one executable CTest test. Explain the build/test commands and the dependency trade-offs. Do not modify files or install anything yet. Ask me about missing prerequisites.

After reviewing the plan:

> Implement only the approved milestone-1 scaffold. Run the configured build and tests. Do not initialize frameworks or dependencies outside this repository without approval; report any blockers. Explain how CMake discovers targets and how CTest finds the test. Do not commit.

Learning check: explain configure vs build vs test and find each file yourself.

## 2. Calculation engine

> Implement milestone 2 from PROJECT_SPEC.md, keeping the acoustic calculation pure and separate from HTTP. Write the deterministic formula tests and input-boundary tests. Explain the 20*log10 distance term, incoherent summation, the one-metre clamp and why an empty field has null values. Review numerical stability and execute the tests. Avoid over-engineering.

Learning check: calculate the two-source example manually and explain vector ownership, RAII, const references, complexity O(cells * sources), and floating-point tolerance.

## 3. API

> Implement milestone 3. Compare lightweight C++ HTTP and JSON options, recommend a pinned dependency setup, then wait for approval before downloading new dependencies. Use the v1 request/response contract and consistent validation errors. Include malformed JSON, empty setup and grid-bound integration tests. Bind only to 127.0.0.1 for development and document exact curl commands using the actual port.

Learning check: explain the separation between domain and transport, HTTP 400 vs 500, JSON null, request limits and CORS/dev proxy.

## 4. Angular frontend

> Inspect the installed Node.js and npm versions. Propose a supported Angular CLI version and local project structure with strict TypeScript. After approval, scaffold only the Angular application and typed API client; build the editable room and speaker form with validation. Configure a dev proxy to the actual local C++ server. Mock the API for tests. Keep acoustic calculations in the backend.

Learning check: explain component boundaries, typed interfaces, dependency injection, observable error handling, form validation, and rendering update strategy.

## 5. Interactive visualisation

> Implement milestone 5 using an original 2D layout and Canvas 2D for heatmap rendering. Provide source editing, drag/drop where appropriate, keyboard-accessible form controls, an explicit legend and no-data state, and robust request-state handling. Recalculate through the backend, not a duplicated TypeScript formula. Test coordinate conversion, row-major mapping, stale responses and a complete local workflow.

Learning check: demonstrate a valid scene, a rejected request, empty input, and an updated calculation after moving a speaker.

## 6. Quality, profile and release

> Review the working code for correctness, readability, memory/resource safety, input validation and accessibility. Identify specific issues before editing. Add a reproducible benchmark and record only measured results. Add CI that builds and runs the real backend and frontend checks. Update README with verified local setup, API examples, limitations and a repeatable demo. Do not deploy or claim unexecuted checks.

Learning check: explain one genuine issue from the review and how you verified the fix, one profiling observation and a trade-off. Run the demo from a clean checkout if possible.

## 7. Optional AI-enabled idea

> Propose a simple deterministic low-coverage recommendation based on coverage grid values. Specify measurable success criteria, safety limitations, and tests. Distinguish this heuristic from real AI. If you recommend an AI model, compare it against the heuristic, describe evaluation, privacy, cost and failure modes, and do not call an external AI service without my approval.

## Technical demonstration

Prepare a 3–5 minute demonstration in English:

1. Problem and relevance: a sound technician needs a quick 2D visual overview of hypothetical coverage.
2. Architecture: Angular/TypeScript frontend, C++ calculation service, HTTP/JSON boundary.
3. Demo: create/edit sources, calculate heatmap, inspect legend, test invalid input.
4. Quality: unit tests, API validation, actual CI results and any measured performance.
5. AI-assisted development: describe an actual Codex mistake or weakness, how you noticed it, tests or reasoning that disproved it, the fix, and what changed in your engineering workflow.
6. Honest limitations and next steps: free-field model, no physical calibration or interference, and possible extension.

Practise answering:
- Why C++ for the backend instead of putting the calculation in TypeScript?
- How is ownership managed? Where do references make sense?
- What is the computational complexity, and how would you profile larger grids?
- Why use decibel conversion rather than add decibels directly?
- How do you protect the service from invalid input and expensive requests?
- How does Angular prevent stale HTTP results or state inconsistencies?
- Which tests would you write before changing the model?
- How did you validate AI-generated code rather than trusting it?
- What would a professional system require beyond this approximation?
- How would you make cross-platform builds and eventually support tablet interaction?

Do not present the project as employment experience, calibrated acoustics, or a production system. Keep specific examples grounded in changes and tests you actually completed.
