import { z } from 'zod';
import { ThemedColor } from './common.ts';

/**
 * Colour comes in three groups. The lab sets neutrals and status for everyone; a product changes only its accent.
 * The board's "Brand" group is this accent group.
 */
export const NEUTRAL_TOKENS = ['bg', 'bg-2', 'canvas', 'sunken', 'soft', 'raised', 'sidebar', 'scrim', 'night', 'ink', 'ink-2', 'ink-3', 'ink-4', 'line', 'line-2', 'line-strong', 'on-dark', 'on-dark-2'] as const;
export const STATUS_TOKENS = ['success', 'success-tint', 'warning', 'warning-tint', 'danger', 'danger-tint', 'info', 'info-tint'] as const;
export const ACCENT_TOKENS = ['accent', 'accent-2', 'accent-tint', 'on-accent'] as const;

/** What a product may set. Anything else fails validation, so a product can't recolour the lab's neutrals or status colours. */
export const ProductTheme = z.strictObject({
  accent: ThemedColor,
  'accent-2': ThemedColor,
  'accent-tint': ThemedColor,
  'on-accent': ThemedColor,
});
export type ProductTheme = z.infer<typeof ProductTheme>;

/** Relative luminance and WCAG contrast, used to check a product's accent against text and status colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** A product's accent must be readable and must not be mistaken for a status colour. */
export function themeProblems(theme: ProductTheme, status: Record<(typeof STATUS_TOKENS)[number], { light: string; dark: string }>): string[] {
  const problems: string[] = [];
  for (const mode of ['light', 'dark'] as const) {
    if (contrast(theme.accent[mode], theme['on-accent'][mode]) < 4.5) problems.push(`on-accent text is hard to read on accent (${mode})`);
    for (const s of ['success', 'warning', 'danger', 'info'] as const) {
      for (const token of ['accent', 'accent-2'] as const) {
        if (theme[token][mode].toLowerCase() === status[s][mode].toLowerCase()) problems.push(`${token} matches the ${s} colour (${mode}); a button would look like a status`);
      }
    }
  }
  return problems;
}
