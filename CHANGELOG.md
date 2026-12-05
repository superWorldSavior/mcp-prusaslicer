# Changelog

All notable changes to this project will be documented in this file.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/). Versioning:
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## 0.7.0 — 2026-12-05

### Added

- G-code analysis (`analyzeGcode`, exported from `mod.ts`): the estimate parses the
  generated G-code into bounded telemetry returned as `gcodeAnalysis`, with layer
  counts, part bounding box, per-feature time and filament breakdown, Z-height layer
  profile and decimated 2D layer polylines.
- `layer-toolpath` widget: 2D layer cross-section with a Z-height slider, feature
  toggles and X/Y dimensions.
- `print-breakdown` widget: time and filament share by extrusion feature, Z-height layer
  profile and breakdown table.
- `run_snippet` declares all four widgets in `_meta["io.mcpview/views"]` and flags
  results that carry `gcodeAnalysis`.

### Changed

- `print-estimate` and `slicing-profile` widgets reworked; widgets synchronize focus on
  a Compose board.
- Widgets rebuilt on `@mcpview/components` 0.17.0.

## 0.6.1 — 2026-12-04

### Fixed

- Widgets report their rendered height to the host even when the browser suspends
  animation frames in their iframe (for example a tile below the fold of a Compose
  board), so hosts no longer keep a default height. Rebuilt on `@mcpview/view` 0.11.5.
- `parsePrusaTime` accepts the day prefix PrusaSlicer emits for prints of 24 h or more
  (`1d 4h 5m 55s` → `101155` s); such slices previously failed with `SlicingError`. The
  parser now matches the whole string, so unknown units, out-of-order units, or trailing
  text return `null` instead of a partial value.

## 0.6.0 — 2026-12-03

### Fixed

- `run_snippet` now returns the measurement itself as `structuredContent.value`, not the
  tool's `{ content, structuredContent }` envelope, and opens the results viewer like
  the tool does.

### Added

- Two single-purpose MCP App widgets (Preact + `@mcpview/components`), each a small
  panel element rather than a whole-result viewer, replacing the monolithic results
  viewer:
  - `ui://mcp-prusaslicer/print-estimate` (stat): print time with one to three filament
    numbers (mass, length, volume) and, at the widest size, a provenance footer (engine,
    G-code, STL and profile hashes). Nothing else is stacked under the stat: no
    overrides line, no not-checked list. Mass is shown only when the slicer reported it.
  - `ui://mcp-prusaslicer/slicing-profile` (table): the effective slicing parameters
    read back from the emitted G-code (4, then 8, then 14 rows), values the caller
    overrode marked, PrusaSlicer keys and provenance at the widest size.
- Each widget supports three widths (`supportedWidths`, in `SLICER_WIDGETS`) and
  projects its content for the width the host grants (host `containerDimensions` through
  the `@mcpview/components/layout` helpers), so a Compose board can resize it between 3
  sizes.
- `SLICER_WIDGETS`, `SLICER_DEFAULT_WIDGET`, `slicerWidgetByKey` and the widget specs
  are exported from `mod.ts`; `createSlicerServer` returns `registeredWidgets` and
  `hasDefaultWidget` next to `app`.
- `prusaslicer_estimate_fff` and `run_snippet` advertise `print-estimate` as their
  default widget; the measurement stays in `structuredContent.value` for `run_snippet`.
- Every successful `run_snippet` result declares the widgets able to render it in
  `_meta["io.mcpview/views"]` (`name`, `resourceUri`, `title`, `supportedWidths`,
  derived from `SLICER_WIDGETS` through `declaredViews()`), so a Compose board can show
  one snippet result in several widgets (`api.panel(id, { view: "slicing-profile" })`);
  `_meta.ui.resourceUri` stays the default widget.
- `THIRD_PARTY_NOTICES.md`: licence texts of the packages embedded in the widget bundles
  (Preact, zod, acorn, MCP SDK), shipped in the JSR package and the npm bundle.
- Built single-file HTML committed in `src/ui/dist/<widget>/` (`deno task build:ui`,
  freshness check `deno task check:ui:bundle`, part of `release:check`); shipped in the
  JSR package and in the npm bundle (`ui-dist/<widget>/`). The widget bundle is
  reproducible and audited: exact version pins and a committed
  `src/ui/widgets/deno.lock`, `deno bundle --lock --frozen`, `minimumDependencyAge` P1D.

## 0.5.1 — 2026-12-03

### Fixed

- Slicer timeout restores the 0.4.0 guarantee: the child gets `SIGKILL` and the work dir
  is removed only after the process has exited.

## 0.5.0 — 2026-12-03

### Added

- Level-2 Code Mode snippets (`list_snippets` / `run_snippet`) via `@mcpview/compose`:
  each tool is replayable as a snippet (`estimate_fff`) running the same handler.
- npm distribution: `deno task build:npm` (`scripts/build-node.sh`) bundles the server
  for Node.js >= 20 into `dist-node/bin`.

### Changed

- Framework moved from `@casys/mcp-server@0.26.1` to `@mcpview/server@^0.30.2`.
- Runtime-neutral source: `Deno.*` calls replaced by `node:*` modules
  (`src/platform.ts`), so the same code runs under Deno and Node.
- The Docker image and README examples still reference the published 0.4.0 image.

## 0.4.0 — 2026-08-28

### Added

- `effective_config_summary`: a closed, raw-value summary of selected settings from the
  exact emitted `prusaslicer_config` block. Its `config_sha256` equals
  `effective_config_sha256`; absent selected keys are `null` rather than inferred
  defaults.

### Changed

- Enforced the STL-plus-INI contract before any snapshot or slicer process: geometry
  paths must end in `.stl` and pass a bounded ASCII-or-binary STL identity check. `.3mf`
  project paths and archives renamed to `.stl` are refused fail-closed. Common ZIP
  signatures are rejected before binary-STL admission, and the private STL copy is
  revalidated before it can reach PrusaSlicer.
- The release gate now installs the qualified `prusa-slicer=2.9.2+dfsg-1` engine and
  runs the native suite, including assertions against the configuration block emitted by
  the real slicer, before JSR or container-image publication. Release image tags must
  match the package version.

## 0.3.1 — 2026-08-27

### Changed

- `--stdio` now starts the server's native MCP stdio transport. It accepts legacy
  `2025-06-18` initialization and dispatches tool calls directly, while the stateless
  HTTP transport remains unchanged.

## 0.3.0 — 2026-08-25

- `prusaslicer_estimate_fff` returns `engine_name` and `engine_version` parsed from the
  G-code `; generated by` header.
- `effective_config_sha256` is the SHA-256 of the exact emitted `prusaslicer_config`
  block (`begin` through `end` markers), not of the input INI.
- `overrides_applied` lists only the caller-provided print overrides that were forwarded
  (`layer_height_mm`, `infill_percent`, `filament_density_g_cm3`).
- `timeout_ms` is validated as a positive integer in the JSON Schema, the tool handler,
  and the PrusaSlicer bridge.
- Unit tests call the production G-code parser (`parseGcodeStats`) instead of
  re-implementing the statistic regexes.
- Published on JSR as `@casys/mcp-prusaslicer@0.3.0`. Package metadata and server
  runtime identity are aligned at 0.3.0.
- Multi-architecture GHCR image
  `ghcr.io/casys-ai/mcp-prusaslicer@sha256:628b2c06c7a184eb1542650787d146e42ec151d916953c4ee77a24783a90db97`.
  Both `linux/amd64` and `linux/arm64` OCI labels point to commit
  `f1cf6dd5489f64f53458117f291a5bd779ed1efb`.

## 0.2.0

- `scripts/stdio-shim.ts`: stdio → stateless-HTTP adapter. Classic-SDK stdio clients
  (Docker MCP Toolkit, desktop hosts) get `initialize` answered locally from
  `server/discover`; everything else is forwarded in the 2026-07-28 stateless envelope,
  which is the only revision the server accepts on the wire.
- `docker-entrypoint.sh`: the image now has two run modes — `http` (default, unchanged)
  and `stdio` (`docker run -i <image> stdio`).

## [0.1.0] — 2026-08-05

### Added

- `prusaslicer_estimate_fff` — FDM slicing estimation via PrusaSlicer CLI. Caller
  supplies a `stl_path` (absolute path) and a `profile_ini_path` (absolute path to a
  PrusaSlicer INI); the tool returns print-time and material-consumption measurements
  from the real G-code comment block. No prices emitted (pricing is downstream,
  erpnext).

- Input overrides on top of the profile: `layer_height_mm` (`--layer-height`),
  `infill_percent` (`--fill-density N%`), `filament_density_g_cm3`
  (`--filament-density`). Each forwarded as an explicit CLI flag.

- Input attestation: `snapshotStlArtifact` and `snapshotIniArtifact` copy both inputs
  into private temp directories, compute SHA-256, optionally verify caller-supplied
  digests (`stl_sha256`, `profile_sha256`), and freeze the copies read-only (0o400)
  before any subprocess sees them. The attestations are returned as `stl_artifact` and
  `profile_artifact`.

- Output fields:
  - `print_time_s` — normal-mode estimate in integer seconds
  - `print_time_normal_mode` — raw G-code string (e.g. `"19m 50s"`)
  - `print_time_silent_mode` — raw G-code string or null
  - `filament_length_mm` — filament path length in mm
  - `filament_volume_mm3` — filament volume in mm³ (G-code cm³ × 1000)
  - `filament_mass_g` — filament mass in grams; **absent (not null) when
    `filament_density` is not set in the profile or the override**
  - `gcode_sha256` — SHA-256 of the produced G-code (non-deterministic; PrusaSlicer
    embeds a build timestamp)
  - `not_checked` — explicit list of unverified aspects

- `parsePrusaTime` — exported pure function; parses PrusaSlicer time strings
  (`"12m 45s"`, `"1h 2m 30s"`, `"45s"`, `"2h"`) to integer seconds.

- Stateless HTTP MCP server on port 3022 (`transport: "stateless"`, protocol
  `2026-07-28`).

- Test fixtures generated by the real engine:
  - `tests/fixtures/cube_20mm.stl` — exact 20 mm cube, 12 triangles (generated by
    `scripts/gen_cube_20mm_stl.ts`).
  - `tests/fixtures/pla_0.4_0.2.ini` — PLA test profile (non-production; 0.4 mm nozzle,
    0.2 mm layer, PLA 1.24 g/cm³, 20% infill).
  - `tests/fixtures/cube_20mm_pla.gcode` — truncated G-code produced by the real
    PrusaSlicer 2.9.2 on 2026-08-05; header + stat block (stat lines are the ground
    truth for unit tests). Generated by `scripts/gen_cube_20mm_gcode_fixture.ts`.

- The suite covers `parsePrusaTime`, G-code fixture parsing against committed real
  stats, schema invariants, MCP wire behavior, input validation, and native integration.
  Native checks are gated behind `PRUSASLICER_RUN_NATIVE=1`.

### Reference measurements (PrusaSlicer 2.9.2, aarch64 Debian trixie)

**20 mm cube + `pla_0.4_0.2.ini` (PLA 1.24 g/cm³, 0.4 mm nozzle, 0.2 mm layer, 20%
infill):**

- `filament used [mm]` = 1487.15 → `filament_length_mm` = 1487.15
- `filament used [cm3]` = 3.58 → `filament_volume_mm3` = 3580
- `filament used [g]` = 4.44 → `filament_mass_g` = 4.44
- `estimated printing time (normal mode)` = 19m 50s → `print_time_s` = 1190
- `estimated printing time (silent mode)` = 20m 40s

**10 mm cube + same profile:**

- `filament used [mm]` = 426.64
- `filament used [cm3]` = 1.03 → `filament_volume_mm3` = 1030
- `filament used [g]` = 1.27
- `estimated printing time (normal mode)` = 12m 45s → `print_time_s` = 765
- `estimated printing time (silent mode)` = 12m 50s

### Engine

- PrusaSlicer 2.9.2+UNKNOWN (Debian trixie, `apt install prusa-slicer`, arm64)
- CLI:
  `prusa-slicer --load <profile.ini> [overrides...] --export-gcode --output <out.gcode> <in.stl>`
