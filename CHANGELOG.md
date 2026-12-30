# Changelog

## 1.0.0 · 2026-12-29

SoundField Lab brings a C++20 acoustic model and a browser-based room editor together in a single application. The **Directional pair**, **L-shaped room** and **Reflections** examples demonstrate how speaker orientation, visibility and one-bounce paths affect an estimated horizontal field.

### Workspace

- Edit loudspeakers, room outlines, walls and obstacles. Import and calibrate a floor plan. Inspect a listener reading, individual cells or the same field in a schematic 3D view.
- Save projects locally, restore a draft or exchange version 1 JSON files. Undo and redo remain available across editing gestures.
- The compact toolbar leaves more room for the map on laptops and phones. Example descriptions, the quick guide, mode labels and higher-contrast reflection paths help explain each view.

### Performance and reliability

- Reuse source intensities and mirror images, serialize dense results without a second array of JSON nodes and keep the heatmap through visibility changes.
- The local two-source 160 × 96 median fell from 1.890 to 0.460 ms. See [performance results](docs/engineering/PERFORMANCE.md) for methodology, variability and limitations.
- Filter imported metadata before HTTP requests, preserve edits made during a save, ignore outdated loads and notifications when switching projects, and drain accepted requests during gateway shutdown.
- Add optional benchmarks, field comparison, browser and gateway checks, documentation link validation and CI formatting checks.

### Compatibility

The HTTP v1 routes and saved project v1 format remain in place. The Docker service continues to use the platform port and native health endpoint. 3D requires WebGL. The model estimates relative levels and has no calibrated safety or exposure assessment capability.
