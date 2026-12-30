# SoundField Lab documentation

Start with the [interactive demo and setup](../README.md) or browse the [workspace](assets/workspace.webp), [directional pair](assets/directional-coverage.webp), [irregular room](assets/irregular-room.webp), [reflections](assets/reflections.webp), [3D view](assets/visualization-3d.webp) and [phone layout](assets/workspace-390.webp).

| Question | Guide |
|---|---|
| Which component owns a project, request or frame? | [System architecture and diagrams](architecture/SYSTEM_ARCHITECTURE.md) |
| How do levels, geometry and paths work? | [Acoustic model](acoustics/ACOUSTIC_MODEL.md) |
| How do I submit a layout? | [HTTP API v1](api/API_REFERENCE.md) |
| What was measured and how can I reproduce it? | [Performance](engineering/PERFORMANCE.md) |
| Which defects and trade-offs were found? | [Code review](engineering/CODE_REVIEW.md) |
| How do I verify a change locally? | [Tests, sanitizers, integration and accessibility](engineering/TESTING.md) |
| How is the runtime packaged and rolled back? | [Deployment](deployment/DEPLOYMENT.md) |
| What is in the candidate? | [Release notes](../CHANGELOG.md) |

## Learning material

- [Performance engineering · Português do Brasil](learning/PERFORMANCE_ENGINEERING.md)
- [Editor, acústica e WebGL · Português do Brasil](learning/MILESTONE_5B_WALKTHROUGH.md)
- [Angular walkthrough](learning/FRONTEND_WALKTHROUGH.md)

## Design and history

The [project specification](PROJECT_SPEC.md) records the original constraints and the 5B extension. Historical descriptions and measurements refer to their own revision. For current behavior use the guides above.

[Backend review](history/BACKEND_REVIEW.md) · [Engineering log](history/ENGINEERING_LOG.md) · [5B checkpoint](history/MILESTONE_5B_PROGRESS.md) · [Development playbook](history/CODEX_PLAYBOOK.md) · [Release preparation checkpoint](MILESTONE_6_PROGRESS.md)
