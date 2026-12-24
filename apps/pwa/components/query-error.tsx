import { CircleAlert } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/** Replaces a list that failed to load and has nothing cached to show. */
export function QueryErrorCard({
  onRetry,
  title = "We couldn’t load this",
}: {
  onRetry: () => void;
  title?: string;
}) {
  return (
    <div role="alert">
      <EmptyState
        icon={CircleAlert}
        title={title}
        action={
          <Button variant="quiet" size="lg" onClick={onRetry}>
            Try again
          </Button>
        }
      >
        Check your connection and try again.
      </EmptyState>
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
      className="flex items-center justify-between gap-3 rounded-[20px] bg-card py-1 pl-4 pr-3"
    >
      <p className="min-w-0 text-sm text-muted-foreground">{message}</p>
      <Button size="inline" variant="link" disabled={retrying} onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
