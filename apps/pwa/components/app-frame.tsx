import type { ReactNode } from "react";

/** The app's column on screen: keeps clear of notches and the keyboard. */
export function AppFrame({ children }: { children: ReactNode }) {
  return <div className="app-shell mx-auto flex max-w-xl flex-col">{children}</div>;
}
