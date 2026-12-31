import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

export function Toaster(props: React.ComponentProps<typeof Sonner>) {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "light" ? "light" : "dark"}
      toastOptions={{
        classNames: {
          toast: "!rounded-2xl !border-field-border !bg-popover !text-foreground !font-sans",
          description: "!text-muted-foreground",
          error: "[&_[data-icon]]:text-danger-text",
          success: "[&_[data-icon]]:text-positive-text",
        },
      }}
      {...props}
    />
  );
}
