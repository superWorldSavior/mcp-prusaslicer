/**
 * Width tiers of a widget.
 *
 * A widget declares three `supportedWidths`; the host grants one of them (a Compose board snaps
 * its resize handle between exactly these) or, in a standalone host, any width. The widget does
 * not compare the width to magic breakpoints: it picks the declared width closest to the width
 * it was granted, and that rank is its size. The granted width itself comes from the host
 * context (`containerDimensions`) through the `@mcpview/components/layout` helpers.
 *
 * @module
 */

/** Rank of the granted width among the widget's declared widths. */
export type WidgetSize = "sm" | "md" | "lg";

const SIZES: readonly WidgetSize[] = ["sm", "md", "lg"];

/**
 * The size for a granted width: the rank of the closest declared width. An unknown width
 * (`null`: nothing announced, nothing measured yet) reads as the widest, which is what a
 * standalone host without a resize handle should show.
 */
export function widgetSize(
  width: number | null,
  supportedWidths: readonly [number, number, number],
): WidgetSize {
  if (width === null || !Number.isFinite(width)) return "lg";
  let best = 0;
  for (let index = 1; index < supportedWidths.length; index += 1) {
    const candidate = supportedWidths[index] as number;
    const current = supportedWidths[best] as number;
    // On an exact tie between two declared widths the wider one wins.
    if (Math.abs(candidate - width) <= Math.abs(current - width)) best = index;
  }
  return SIZES[best] as WidgetSize;
}

/** Pick the value of the current size. */
export function bySize<T>(
  size: WidgetSize,
  values: { readonly sm: T; readonly md: T; readonly lg: T },
): T {
  return values[size];
}
