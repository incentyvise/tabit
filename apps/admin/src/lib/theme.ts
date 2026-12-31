import { useTheme } from "next-themes";

export function useToggleTheme() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme !== "light";
  return { dark, toggle: () => setTheme(dark ? "light" : "dark") };
}
