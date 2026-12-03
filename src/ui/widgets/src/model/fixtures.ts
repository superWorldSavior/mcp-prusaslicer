/** Realistic slicer results shared by the widget tests and the browser harness. */

const CONFIG_VALUES = {
  printer_technology: "FFF",
  nozzle_diameter: "0.4",
  layer_height: "0.2",
  first_layer_height: "0.2",
  fill_density: "15%",
  fill_pattern: "gyroid",
  perimeters: "2",
  top_solid_layers: "5",
  bottom_solid_layers: "4",
  support_material: "0",
  support_material_auto: "1",
  filament_diameter: "1.75",
  filament_density: "1.24",
  gcode_flavor: "marlin2",
};

const NOT_CHECKED = [
  "Bed adhesion (first-layer adhesion to build plate) is not verified.",
  "Warping risk is not assessed; use a brim or enclosure settings in the profile if needed.",
  "Print-time accuracy depends on printer firmware and acceleration settings.",
];

/** One `prusaslicer_estimate_fff` result: PLA 20 mm cube, mass present. */
export function estimateResult() {
  return {
    print_time_s: 1190,
    print_time_normal_mode: "19m 50s",
    print_time_silent_mode: "21m 3s",
    filament_length_mm: 1234.5678,
    filament_volume_mm3: 2969.2,
    filament_mass_g: 3.68,
    gcode_sha256: "a1".repeat(32),
    engine_name: "PrusaSlicer",
    engine_version: "2.9.1",
    effective_config_sha256: "b2".repeat(32),
    effective_config_summary: { config_sha256: "b2".repeat(32), values: CONFIG_VALUES },
    overrides_applied: {},
    not_checked: NOT_CHECKED,
    stl_artifact: {
      sha256: "c3".repeat(32),
      bytes: 684,
      source_path: "/parts/cube_20mm.stl",
    },
    profile_artifact: {
      sha256: "d4".repeat(32),
      bytes: 1200,
      source_path: "/profiles/pla.ini",
    },
  };
}

/** Long print, caller overrides, no density in the profile: mass absent, some keys null. */
export function longOverriddenResult() {
  const { filament_mass_g: _mass, ...rest } = estimateResult();
  return {
    ...rest,
    print_time_s: 13950,
    print_time_normal_mode: "3h 52m 30s",
    print_time_silent_mode: null,
    filament_length_mm: 48210.4,
    filament_volume_mm3: 115963.9,
    effective_config_summary: {
      config_sha256: "b2".repeat(32),
      values: {
        ...CONFIG_VALUES,
        layer_height: "0.15",
        fill_density: "20%",
        filament_density: null,
        fill_pattern: null,
      },
    },
    overrides_applied: { layer_height_mm: 0.15, infill_percent: 20 },
  };
}

/** A tool error as `run_snippet` returns it. */
export function errorResult() {
  return {
    isError: true,
    content: [{ type: "text", text: "prusa-slicer binary not found" }],
    structuredContent: {
      error: { code: "UPSTREAM_ERROR", message: "prusa-slicer binary not found" },
    },
  };
}
