# SoundField Lab — agent instructions

## Mission

Build an educational, original 2D audio coverage planning tool. C++ implements the calculation engine and server; Angular and TypeScript implement the browser UI. This is your collaborator's learning project: explain consequential decisions and preserve the ability to reproduce and understand the work.

Read docs/PROJECT_SPEC.md before implementing any feature. Work only on the milestone asked for in the current prompt.

## Engineering conventions

- Prefer C++20, RAII, standard-library value types, const-correctness, and explicit ownership. Avoid unnecessary raw owning pointers, global mutable state, and premature abstractions.
- Separate pure calculation/domain logic from HTTP/JSON. Keep the core testable without the server.
- Use CMake and CTest; adopt an appropriate unit-test framework if justified. Pin third-party versions and document dependencies.
- Prefer Angular standalone components, strict TypeScript, focused services, typed API contracts, semantic HTML and accessible controls. Preserve existing conventions if generated tooling differs.
- The engine runs in C++; the frontend may perform only presentation and interaction calculations. Never duplicate acoustic formulas in TypeScript.
- Validate all input at the API boundary. Bound grid and source counts, reject NaN/infinity and degenerate dimensions, and return structured errors. Do not expose credentials.
- Use the defined free-field approximation only. Clearly label the visualization as estimated; do not imply calibrated SPL or professional accuracy.
- Add deterministic tests for every behavior change and edge case. Run the actual commands and report their outputs or limitations.
- Avoid introducing cloud/API costs, external AI inference, Docker, databases, or authentication unless explicitly authorized or required for the selected milestone.
- Verify official docs for package versions and commands; do not assume this system is Ubuntu or that a required tool exists.
- Do not install global or system packages, deploy externally, rewrite Git history, commit, push, or delete unrelated work without user approval.
- For each milestone: inspect first, propose a concise plan, make a small change, run checks, summarize altered files/trade-offs and teach the relevant concepts.
- Do not fabricate test results, benchmark measurements, user impact, or interview anecdotes. Ask the user to review diffs before committing.
