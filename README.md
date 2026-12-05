# @casys/mcp-prusaslicer

[![JSR](https://jsr.io/badges/@casys/mcp-prusaslicer)](https://jsr.io/@casys/mcp-prusaslicer)
[![npm](https://img.shields.io/npm/v/@casys/mcp-prusaslicer?logo=npm&color=cb3837)](https://www.npmjs.com/package/@casys/mcp-prusaslicer)
[![CI](https://github.com/superWorldSavior/mcp-prusaslicer/actions/workflows/ci.yml/badge.svg)](https://github.com/superWorldSavior/mcp-prusaslicer/actions/workflows/ci.yml)
[![MCP](https://img.shields.io/badge/MCP-server-1f6feb?logo=modelcontextprotocol&logoColor=white)](https://modelcontextprotocol.io)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Let an AI agent slice a 3D model with
[PrusaSlicer](https://github.com/prusa3d/PrusaSlicer) and read back what the slicer
reports: print time, filament length, volume and mass, and the effective slicing
settings. The server runs the real PrusaSlicer CLI on an STL and an INI profile you
provide, then parses the statistics written into the generated G-code. Results come back
as structured data and as four interactive views.

> Built on [@mcpview](https://github.com/mcpview/mcpview), the MCP server framework with
> interactive views.

## Screenshots

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/print-estimate.png" alt="Print time and filament use of a bracket" width="100%"><br>
      <sub><b>print-estimate</b> — print time, filament length, volume and mass</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/slicing-profile.png" alt="Effective slicing parameters read back from the G-code" width="100%"><br>
      <sub><b>slicing-profile</b> — effective settings emitted by PrusaSlicer, overrides marked</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/layer-toolpath.png" alt="Interactive 2D layer-by-layer G-code toolpath cross-section viewer" width="100%"><br>
      <sub><b>layer-toolpath</b> — 2D extrusion cross-sections with Z-height scrubber, support/bridge markers and feature toggles</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/print-breakdown.png" alt="Feature overhead distribution, Z-height layer profile and breakdown table" width="100%"><br>
      <sub><b>print-breakdown</b> — time and filament share by extrusion feature, Z-height layer profile and breakdown table</sub>
    </td>
  </tr>
</table>

The `print-estimate` and `slicing-profile` images come from one real
`prusaslicer_estimate_fff` call (PrusaSlicer 2.9.2, a 60 × 40 × 30 mm bracket, two
overrides: layer height and infill). The input and result are in `docs/fixtures/`;
regenerate the images with `deno task capture:docs`.

## At a glance

- Runs the real PrusaSlicer CLI headlessly; no display is needed.
- Takes a caller-owned `.stl` and PrusaSlicer INI profile. No profile is bundled and no
  print setting is hidden.
- Three optional overrides: layer height, infill percentage, filament density.
- Returns print time (normal and silent mode), filament length (mm), volume (mm³) and
  mass (g), as PrusaSlicer wrote them into the G-code.
- Reads back the effective configuration PrusaSlicer emitted, so you see the settings
  that were really used.
- Parses the generated G-code into bounded telemetry (per-feature time and filament
  breakdown, Z-height layer profile, sampled 2D layers) for the toolpath and breakdown
  views.
- Hashes both inputs with SHA-256 and checks them against hashes you supply.
- Every result carries a `not_checked` list of what it does not establish.

Limits: print time is PrusaSlicer's estimate, not a measured print. The server does not
evaluate bed adhesion, warping, shrinkage or dimensional tolerance, and it computes no
price, machine rate or quote. Multi-material and multi-extruder profiles are not tested.
Inputs are STL only; a 3MF project is refused.

## Quick start

Requirements: PrusaSlicer 2.9.2 on `PATH` (the container image already includes it),
plus [Deno](https://deno.com) 2 or Node.js for the published packages.

Published package on JSR (stdio):

```json
{
  "mcpServers": {
    "prusaslicer": {
      "command": "deno",
      "args": ["run", "-A", "jsr:@casys/mcp-prusaslicer@0.6.1/server", "--stdio"]
    }
  }
}
```

Published package on npm (stdio):

```json
{
  "mcpServers": {
    "prusaslicer": {
      "command": "npx",
      "args": ["-y", "@casys/mcp-prusaslicer", "--stdio"]
    }
  }
}
```

Container image (stdio, PrusaSlicer inside). Mount the folder that holds your STL and
profile read-only:

```json
{
  "mcpServers": {
    "prusaslicer": {
      "command": "docker",
      "args": [
        "run",
        "--rm",
        "-i",
        "-v",
        "/path/to/parts:/data:ro",
        "ghcr.io/superworldsavior/mcp-prusaslicer:latest",
        "stdio"
      ]
    }
  }
}
```

Source checkout:

```bash
deno run -A server.ts --stdio
```

HTTP: without `--stdio` the server runs as stateless Streamable HTTP on `/mcp`, default
`127.0.0.1:3022`.

```bash
deno task serve                      # from a checkout, port 3022
deno run -A jsr:@casys/mcp-prusaslicer@0.6.1/server --port=3022
docker run --rm -p 127.0.0.1:3022:3022 -v "$PWD/tests/fixtures:/data:ro" \
  ghcr.io/superworldsavior/mcp-prusaslicer:latest http
```

Check that it is up with a `tools/list` call:

```bash
curl -sS -X POST http://127.0.0.1:3022/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' \
  -H 'Mcp-Method: tools/list' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'
```

The server accepts protocol `2026-07-28` and, over stdio, classic clients that
initialize with `2025-06-18`.

## Tools

| Tool                       | What it does                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `prusaslicer_estimate_fff` | Slices an STL with a PrusaSlicer INI profile and returns print time, filament use, the effective configuration and input hashes. |
| `list_snippets`            | Lists the saved Code Mode snippets and their input schemas. The only snippet is `estimate_fff`, which replays the tool above.    |
| `run_snippet`              | Runs a snippet by name and returns its value, with the views that can display it in `_meta["io.mcpview/views"]`.                 |

## Viewers

Each view is a small MCP App that shows one reading and adapts to the width its host
grants.

| Resource                               | Shows                                                                          | Fed by                                    |
| -------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------- |
| `ui://mcp-prusaslicer/print-estimate`  | Print time and up to three filament numbers (mass, length, volume)             | `prusaslicer_estimate_fff`, `run_snippet` |
| `ui://mcp-prusaslicer/slicing-profile` | The 14 slicing parameters read back from the G-code, overrides marked          | `prusaslicer_estimate_fff`, `run_snippet` |
| `ui://mcp-prusaslicer/layer-toolpath`  | 2D layer cross-sections with Z-height scrubber and feature toggles             | results carrying `gcodeAnalysis`          |
| `ui://mcp-prusaslicer/print-breakdown` | Feature time/filament distribution, Z-height layer profile and breakdown table | results carrying `gcodeAnalysis`          |

`prusaslicer_estimate_fff` and `run_snippet` advertise `print-estimate` by default and
declare all four views in `_meta["io.mcpview/views"]`, so a Compose board can show the
same result in several views. At the narrowest width a view shows the essential reading;
at the widest, the full detail with a provenance footer (engine, G-code, STL, profile
and config SHA-256). Mass is shown only when the slicer reported it. `SLICER_WIDGETS`,
exported from `mod.ts`, lists the URIs, kinds and `supportedWidths` for a host to read:

```ts
import { SLICER_WIDGETS } from "jsr:@casys/mcp-prusaslicer";
```

## Configuration

| Setting                      | Default     | Effect                                                      |
| ---------------------------- | ----------- | ----------------------------------------------------------- |
| `--stdio`                    | off         | Native MCP stdio instead of HTTP. Not combined with others. |
| `--port`, `MCP_PORT`         | `3022`      | HTTP port.                                                  |
| `--hostname`, `MCP_HOSTNAME` | `127.0.0.1` | HTTP bind address. The container image binds `0.0.0.0`.     |

The tests use `PRUSASLICER_RUN_NATIVE=1` and `PRUSASLICER_RUN_PUBLISHED_ARTIFACTS=1` to
opt into runs that need the real engine or the published artifacts.

## Tool contract

### Inputs of `prusaslicer_estimate_fff`

| Field                    | Type    | Required | Description                                                         |
| ------------------------ | ------- | -------- | ------------------------------------------------------------------- |
| `stl_path`               | string  | yes      | Absolute `.stl` path that passes bounded ASCII/binary STL admission |
| `profile_ini_path`       | string  | yes      | Absolute path to the caller-owned PrusaSlicer INI                   |
| `stl_sha256`             | string  | no       | Expected 64-character SHA-256 of the STL snapshot                   |
| `profile_sha256`         | string  | no       | Expected 64-character SHA-256 of the profile snapshot               |
| `layer_height_mm`        | number  | no       | Positive override forwarded as `--layer-height N`                   |
| `infill_percent`         | number  | no       | Integer 0–100 override forwarded as `--fill-density N%`             |
| `filament_density_g_cm3` | number  | no       | Positive override forwarded as `--filament-density N`               |
| `timeout_ms`             | integer | no       | Positive integer subprocess timeout in ms; default 120000           |

The effective configuration is the supplied INI plus the three explicit overrides. The
server injects no bundled production profile and does not check that an INI is complete;
PrusaSlicer owns the behavior of omitted keys. For repeatable work, export a complete
profile, keep it under change control, and supply `profile_sha256`. The file
`tests/fixtures/pla_0.4_0.2.ini` is a small test profile, not a recommended one.

### Outputs

| Field                      | Always present | Semantics                                                                                    |
| -------------------------- | -------------- | -------------------------------------------------------------------------------------------- |
| `print_time_s`             | yes            | Parsed normal-mode PrusaSlicer estimate in seconds                                           |
| `print_time_normal_mode`   | yes            | Raw normal-mode G-code string such as `19m 50s`                                              |
| `print_time_silent_mode`   | yes            | Raw silent-mode string, or `null` when the line is absent                                    |
| `filament_length_mm`       | yes            | Parsed `filament used [mm]` G-code statistic                                                 |
| `filament_volume_mm3`      | yes            | Parsed `filament used [cm3]`, converted to mm³ and rounded to two decimals                   |
| `filament_mass_g`          | no             | Positive parsed `filament used [g]`; absent rather than `null` when unavailable or zero      |
| `gcode_sha256`             | yes            | SHA-256 of the generated G-code before its temporary directory is removed                    |
| `engine_name`              | yes            | Slicer name parsed from the G-code `; generated by` header                                   |
| `engine_version`           | yes            | Slicer version parsed from the G-code `; generated by` header                                |
| `effective_config_sha256`  | yes            | SHA-256 of the exact emitted `prusaslicer_config` block, begin through end markers           |
| `effective_config_summary` | yes            | Closed raw-value projection from that same block; its `config_sha256` equals the field above |
| `overrides_applied`        | yes            | Caller-provided overrides that were forwarded; `{}` when none were supplied                  |
| `stl_artifact`             | yes            | `{ sha256, bytes, source_path }` for the exact STL snapshot consumed                         |
| `profile_artifact`         | yes            | `{ sha256, bytes, source_path }` for the exact INI snapshot consumed                         |
| `gcodeAnalysis`            | no             | Bounded G-code telemetry (bounding box, per-feature breakdown, Z-profile and sampled layers) |
| `not_checked`              | yes            | Explicit limits of the result                                                                |

The mass is PrusaSlicer's G-code statistic; the server does not recompute it as volume ×
density. If the emitted value is absent or zero, the field is omitted and no density or
mass is invented. The text `content` is a short summary for the model; use
`structuredContent` for automation.

`gcode_sha256` attests the transient output of that call. It is not a reproducibility
guarantee or a download handle: PrusaSlicer embeds a build timestamp, so identical
inputs sliced on different dates give different hashes, and the G-code bytes are not
returned. `engine_name` and `engine_version` come from the G-code header, not from the
binary on `PATH`.

### Effective configuration summary

`effective_config_summary` is a closed, raw-value projection of selected keys in the
`; prusaslicer_config = begin` … `end` block PrusaSlicer emitted: `printer_technology`,
`nozzle_diameter`, `layer_height`, `first_layer_height`, `fill_density`, `fill_pattern`,
`perimeters`, `top_solid_layers`, `bottom_solid_layers`, `support_material`,
`support_material_auto`, `filament_diameter`, `filament_density` and `gcode_flavor`.
Values are returned as emitted, including multi-extruder lists. `null` means the key was
absent from the block; the server infers no default. A duplicated selected key is
rejected.

### 3MF project inputs

This tool accepts an STL plus an INI, not a 3MF project. A `.3mf` passed through
`stl_path` is refused before any snapshot or slicer process. A file renamed to `.stl` is
refused unless its head and tail identify an ASCII STL or its binary triangle count
matches the file size exactly. ZIP signatures are refused before the binary size check.
The upstream
[PrusaSlicer CLI documentation](https://github.com/prusa3d/PrusaSlicer/wiki/Command-Line-Interface)
says 3MF input can carry its own profiles, but profile precedence and provenance for
that case are not qualified here.

## What the estimate does not establish

The `not_checked` array is part of every result. In particular:

- Print time comes from PrusaSlicer's estimator, not an observed print. Firmware,
  acceleration and machine behavior change the real duration, and no error band against
  observed time is provided.
- Bed adhesion, warping, shrinkage and dimensional tolerance are not evaluated.
- Material statistics follow the generated toolpath: with supports disabled in the
  profile, no support material is counted.
- Multi-material and multi-extruder profiles are not covered by the test suite.
- No filament price, machine rate, labor or quote is computed.

## Engine and reference values

The Dockerfile pins Debian's `prusa-slicer=2.9.2+dfsg-1`. The CLI runs headlessly:

```text
prusa-slicer --load <profile.ini> [overrides...] \
  --export-gcode --output <out.gcode> <in.stl>
```

Reference run for the committed 20 mm cube `tests/fixtures/cube_20mm.stl` with
`tests/fixtures/pla_0.4_0.2.ini` (0.4 mm nozzle, 0.2 mm layer, 20% infill, PLA 1.24
g/cm³), PrusaSlicer 2.9.2 on aarch64 Debian trixie:

| Field                    | Value     |
| ------------------------ | --------- |
| `print_time_s`           | 1190      |
| `print_time_normal_mode` | `19m 50s` |
| `filament_length_mm`     | 1487.15   |
| `filament_volume_mm3`    | 3580      |
| `filament_mass_g`        | 4.44      |

These values qualify the parser against one engine and profile. They are not universal
estimates for parts of similar size. `tests/fixtures/cube_20mm_pla.gcode` holds the real
header and statistics block used by the non-native parser tests.

## Security and trust boundary

The server runs a native slicer on caller-supplied files. Before invoking PrusaSlicer
it:

1. Refuses non-`.stl` paths and content that fails bounded ASCII/binary STL admission.
2. Copies the STL and INI into private temporary directories and revalidates the private
   STL copy, so a change of the source path after the preflight cannot swap in another
   payload.
3. Hashes the private copies with SHA-256 and compares them with `stl_sha256` and
   `profile_sha256` when supplied.
4. Makes both snapshots read-only and passes only those snapshots to PrusaSlicer.
5. Returns the digests, byte counts and original source paths, and deletes the temporary
   G-code after the call.

The hash fields are optional so exploratory calls stay possible; provenance-sensitive
workflows should require both. Keep the HTTP endpoint on loopback unless a trusted
boundary protects it. See [`SECURITY.md`](SECURITY.md) for private vulnerability
reporting.

## Development

```bash
deno task release:check                  # fmt, check, lint, tests, view bundle check
PRUSASLICER_RUN_NATIVE=1 deno task test  # also runs the real engine (PrusaSlicer 2.9.2)
deno task build:ui                       # rebuild src/ui/dist from the view sources
deno task capture:docs                   # regenerate docs/assets/*.png (needs Chrome)
```

```text
server.ts                   HTTP and stdio composition root
src/api/input-artifact.ts   private snapshots and SHA-256 attestation
src/api/prusa-slicer.ts     subprocess bridge and G-code statistic parser
src/tools/estimate.ts       prusaslicer_estimate_fff contract
src/widgets.ts              view catalog (URIs, kinds, widths)
src/ui/widgets/             view sources; built bundles in src/ui/dist/
docs/fixtures/              bracket, profile and the recorded result behind the screenshots
tests/fixtures/             qualified test STL, profile and G-code statistics
```

The main-branch workflow publishes a new JSR and npm version only when the version in
`deno.json` is new. A separate workflow publishes the multi-architecture container image
(`linux/amd64`, `linux/arm64`) to GHCR; `latest` is a moving tag.

## License

MIT
