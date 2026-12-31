/**
 * Emails can't read CSS variables, so this repeats what they use from
 * packages/design: `dark` and `brand` from tokens.css, `light` from light.css.
 * Change them there first; a test checks they match.
 */
export const dark = {
  background: "#08090a",
  card: "#1a1c1f",
  foreground: "#ffffff",
  soft: "#b4bcd0",
  border: "#282a2f",
} as const;

export const light = {
  background: "#f4f5f8",
  card: "#ffffff",
  foreground: "#222326",
  soft: "#4a4f5a",
  border: "#e0e2e7",
} as const;

/** The same in both. */
export const brand = {
  dot: "#5070ff",
  primary: "#5e6ad2",
  "primary-foreground": "#ffffff",
} as const;

/** The rounded corners described in packages/design/README.md. */
export const radius = {
  card: 32,
  panel: 24,
} as const;

export const fontFamily =
  "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
