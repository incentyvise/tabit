import { appConfig } from "@/src/config";

export function LoadingScreen() {
  return (
    // The logo is as big as on the iPhone splash screen shown before it.
    <div className="grid min-h-dvh animate-in place-items-center fade-in">
      <img src={appConfig.icons.md.src} alt={appConfig.name} className="size-[139px]" />
    </div>
  );
}
