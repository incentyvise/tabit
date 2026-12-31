/**
 * Emails can't read CSS variables, so this repeats what they use from
 * packages/design: `dark` and `brand` from tokens.css, `light` and `radius` from
 * email.css. Change them there first; a test checks they match.
 */
export const dark = {
  background: "#08090a",
  card: "#1a1c1f",
  foreground: "#ffffff",
  soft: "#b4bcd0",
  border: "#282a2f",
} as const;

export const light = {
  background: "#f3f4f8",
  card: "#ffffff",
  foreground: "#08090a",
  soft: "#565c6b",
  border: "#e4e6ee",
} as const;

/** The same in both. */
export const brand = {
  dot: "#5070ff",
  primary: "#5e6ad2",
  "primary-foreground": "#ffffff",
} as const;

export const radius = {
  card: 32,
  panel: 24,
} as const;

export const fontFamily =
  "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
