import { wordmark } from "design/wordmark";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox={wordmark.viewBox} role="img" aria-label="Tab" className={cn("h-5 w-auto", className)}>
      <path d={wordmark.letters} className="fill-foreground" />
      <path d={wordmark.dot} className="fill-dot" />
    </svg>
  );
}
