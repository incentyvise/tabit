import { Button } from "@/components/ui/button";

/** Replaces a list that failed to load and has nothing cached to show. */
export function QueryErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-dashed border-border p-8 text-center"
    >
      <p className="text-muted-foreground mb-4">Something went wrong</p>
      <Button variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/** Sits beside content that is still usable after a refresh or load-more failed. */
export function QueryErrorInline({
  message,
  onRetry,
  retrying = false,
}: {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border py-2 pl-4 pr-2"
    >
      <p className="min-w-0 text-xs text-muted-foreground">{message}</p>
      <Button size="sm" variant="ghost" disabled={retrying} onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
