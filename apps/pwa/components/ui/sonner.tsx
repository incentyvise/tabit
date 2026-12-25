import type { ComponentProps, CSSProperties } from "react";
import { Toaster as Sonner } from "sonner";

/** Sonner's own colours, set to the app's panels. */
const COLORS = {
  "--border-radius": "20px",
  "--normal-bg": "var(--secondary)",
  "--normal-border": "transparent",
  "--normal-text": "#ffffff",
  "--success-bg": "var(--positive-panel)",
  "--success-border": "transparent",
  "--success-text": "var(--positive-label)",
  "--error-bg": "var(--danger-panel)",
  "--error-border": "transparent",
  "--error-text": "#ffb0b0",
} as CSSProperties;

export function Toaster(props: ComponentProps<typeof Sonner>) {
  return (
    <Sonner
      theme="dark"
      richColors
      position="top-center"
      offset={{ top: "calc(var(--safe-top) + 12px)" }}
      mobileOffset={{ top: "calc(var(--safe-top) + 12px)" }}
      style={COLORS}
      toastOptions={{
        classNames: {
          toast: "font-sans! text-[15px]! font-medium! shadow-lg!",
          actionButton:
            "h-9! rounded-full! bg-primary! px-4! text-[15px]! text-primary-foreground!",
        },
      }}
      {...props}
    />
  );
}
