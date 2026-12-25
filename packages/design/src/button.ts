/** Class names for buttons, used by the app's <Button> and the website's Button.astro. */
export const buttonBase =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-[transform,background-color,color,opacity] duration-100 active:scale-[0.97] active:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0";

export const buttonVariant = {
  default: "bg-primary text-primary-foreground hover:bg-primary/90",
  quiet: "bg-quiet text-quiet-foreground hover:bg-quiet/80",
  positive: "bg-positive-strong text-white hover:bg-positive-strong/90",
  destructive: "bg-danger-strong text-white hover:bg-danger-strong/90",
  /** On a coloured panel. */
  white: "bg-white text-on-white hover:bg-white/90",
  /** On a sunny panel. */
  dark: "bg-background text-white hover:bg-background/85",
  panel: "bg-panel text-white hover:bg-panel/90",
  ghost: "text-soft hover:bg-white/5",
  link: "text-link",
} as const;

export const buttonSize = {
  default: "h-12 px-5 text-base",
  sm: "h-11 px-4 text-[15px]",
  lg: "h-13 px-5 text-[17px]",
  icon: "size-[46px]",
  /** Text-only actions inside rows. */
  inline: "h-11 px-1.5 text-[15px]",
} as const;

export type ButtonVariant = keyof typeof buttonVariant;
export type ButtonSize = keyof typeof buttonSize;
