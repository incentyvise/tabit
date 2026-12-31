import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtAgo } from "@/lib/format";
import { Button } from "@/components/ui/button";

export function RefreshButton({
  query,
}: {
  query: { isFetching: boolean; dataUpdatedAt: number; refetch: () => unknown };
}) {
  return (
    <Button
      variant="quiet"
      disabled={query.isFetching}
      title={query.dataUpdatedAt ? `Updated ${fmtAgo(query.dataUpdatedAt).toLowerCase()}` : undefined}
      onClick={() => void query.refetch()}
    >
      <RefreshCw className={cn(query.isFetching && "animate-spin")} /> Refresh
    </Button>
  );
}
