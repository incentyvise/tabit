import { appConfig } from "@/src/config";

export function LoadingScreen() {
  return (
    <div className="grid min-h-dvh animate-in place-items-center fade-in">
      <img src={appConfig.icons.md.src} alt={appConfig.name} className="size-32" />
    </div>
  );
}
