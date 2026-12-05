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

/** Realistic aerospace L-bracket estimate carrying full `gcodeAnalysis` telemetry. */
export function analyzedBracketResult() {
  const base = estimateResult();
  return {
    ...base,
    print_time_s: 4320,
    print_time_normal_mode: "1h 12m 0s",
    print_time_silent_mode: "1h 18m 15s",
    filament_length_mm: 9420.5,
    filament_volume_mm3: 22660.0,
    filament_mass_g: 28.1,
    stl_artifact: {
      sha256: "e5".repeat(32),
      bytes: 18420,
      source_path: "/parts/aerospace_l_bracket.stl",
    },
    effective_config_summary: {
      config_sha256: "b2".repeat(32),
      values: {
        ...CONFIG_VALUES,
        fill_density: "25%",
        fill_pattern: "gyroid",
        perimeters: "3",
        support_material: "1",
        support_material_auto: "1",
      },
    },
    gcodeAnalysis: {
      layerCount: 60,
      maxZMm: 12.0,
      boundingBoxMm: {
        minX: 80,
        maxX: 144,
        minY: 80,
        maxY: 124,
        minZ: 0.2,
        maxZ: 12.0,
      },
      featureBreakdown: [
        {
          type: "External perimeter",
          category: "external-perimeter",
          filamentMm: 2180.4,
          filamentSharePct: 23.1,
          estimatedTimeS: 920.5,
          timeSharePct: 24.4,
          moveCount: 1420,
        },
        {
          type: "Perimeter",
          category: "perimeter",
          filamentMm: 2040.2,
          filamentSharePct: 21.7,
          estimatedTimeS: 740.0,
          timeSharePct: 19.6,
          moveCount: 1380,
        },
        {
          type: "Infill",
          category: "infill",
          filamentMm: 1960.0,
          filamentSharePct: 20.8,
          estimatedTimeS: 685.2,
          timeSharePct: 18.2,
          moveCount: 2150,
        },
        {
          type: "Solid infill",
          category: "solid-infill",
          filamentMm: 1340.6,
          filamentSharePct: 14.2,
          estimatedTimeS: 480.3,
          timeSharePct: 12.7,
          moveCount: 980,
        },
        {
          type: "Support",
          category: "support",
          filamentMm: 1480.8,
          filamentSharePct: 15.7,
          estimatedTimeS: 625.0,
          timeSharePct: 16.6,
          moveCount: 1120,
        },
        {
          type: "Bridge",
          category: "bridge",
          filamentMm: 298.5,
          filamentSharePct: 3.2,
          estimatedTimeS: 142.0,
          timeSharePct: 3.8,
          moveCount: 210,
        },
        {
          type: "Skirt/Brim",
          category: "skirt-brim",
          filamentMm: 120.0,
          filamentSharePct: 1.3,
          estimatedTimeS: 48.0,
          timeSharePct: 1.3,
          moveCount: 42,
        },
        {
          type: "Travel",
          category: "travel",
          filamentMm: 0,
          filamentSharePct: 0,
          estimatedTimeS: 129.0,
          timeSharePct: 3.4,
          moveCount: 640,
        },
      ],
      layerProfile: [
        {
          index: 1,
          zMm: 0.2,
          heightMm: 0.2,
          filamentMm: 260,
          estimatedTimeS: 92,
          supportFilamentMm: 0,
        },
        {
          index: 20,
          zMm: 4.0,
          heightMm: 0.2,
          filamentMm: 185,
          estimatedTimeS: 68,
          supportFilamentMm: 48,
        },
        {
          index: 40,
          zMm: 8.0,
          heightMm: 0.2,
          filamentMm: 198,
          estimatedTimeS: 74,
          supportFilamentMm: 52,
        },
        {
          index: 41,
          zMm: 8.2,
          heightMm: 0.2,
          filamentMm: 210,
          estimatedTimeS: 82,
          supportFilamentMm: 0,
        },
        {
          index: 60,
          zMm: 12.0,
          heightMm: 0.2,
          filamentMm: 140,
          estimatedTimeS: 51,
          supportFilamentMm: 0,
        },
      ],
      sampleLayers: [
        {
          index: 1,
          zMm: 0.2,
          heightMm: 0.2,
          filamentMm: 260,
          estimatedTimeS: 92,
          hasSupport: false,
          hasBridge: false,
          paths: [
            {
              category: "skirt-brim",
              points: [[76, 76], [148, 76], [148, 128], [76, 128], [76, 76]],
            },
            {
              category: "external-perimeter",
              points: [[80, 80], [144, 80], [144, 124], [80, 124], [80, 80]],
            },
            {
              category: "solid-infill",
              points: [[82, 84], [142, 84], [142, 92], [82, 92]],
            },
          ],
        },
        {
          index: 25,
          zMm: 5.0,
          heightMm: 0.2,
          filamentMm: 188,
          estimatedTimeS: 70,
          hasSupport: true,
          hasBridge: false,
          paths: [
            {
              category: "external-perimeter",
              points: [[80, 80], [116, 80], [116, 124], [80, 124], [80, 80]],
            },
            {
              category: "perimeter",
              points: [[82, 82], [114, 82], [114, 122], [82, 122], [82, 82]],
            },
            {
              category: "infill",
              points: [[84, 86], [112, 118], [84, 118], [112, 86]],
            },
            {
              category: "support",
              points: [[119, 82], [142, 82], [142, 122], [119, 122]],
            },
          ],
        },
        {
          index: 41,
          zMm: 8.2,
          heightMm: 0.2,
          filamentMm: 210,
          estimatedTimeS: 82,
          hasSupport: false,
          hasBridge: true,
          paths: [
            {
              category: "external-perimeter",
              points: [[80, 80], [144, 80], [144, 124], [80, 124], [80, 80]],
            },
            {
              category: "bridge",
              points: [[116, 84], [142, 84], [142, 120], [116, 120]],
            },
          ],
        },
        {
          index: 60,
          zMm: 12.0,
          heightMm: 0.2,
          filamentMm: 140,
          estimatedTimeS: 51,
          hasSupport: false,
          hasBridge: false,
          paths: [
            {
              category: "external-perimeter",
              points: [[80, 80], [144, 80], [144, 124], [80, 124], [80, 80]],
            },
            {
              category: "solid-infill",
              points: [[82, 84], [142, 84], [142, 120], [82, 120]],
            },
          ],
        },
      ],
    },
  };
}
