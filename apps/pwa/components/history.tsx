import type { ReactNode } from "react";
import { Face } from "@/components/face";
import { McpSourceBadge } from "@/components/mcp-source-badge";
import { formatAppDateTime } from "@/lib/format-date";
import { cn } from "@/lib/utils";

export type HistoryEntry = {
  id: string;
  by: { id: string; name: string };
  at: Date | string;
  body: ReactNode;
  viaMcpClient?: string | null;
};

/** Who changed what, as messages. Oldest first. */
export function History({
  entries,
  userId,
}: {
  entries: readonly HistoryEntry[];
  userId: string;
}) {
  if (entries.length === 0) return null;
  return (
    <section className="mt-4">
      <h2 className="pb-2 text-center text-sm text-muted-foreground">History</h2>
      <ol className="flex flex-col gap-[7px]">
        {entries.map((e) => {
          const mine = e.by.id === userId;
          return (
            <li key={e.id} className={cn("flex items-end gap-2", mine && "justify-end")}>
              {!mine && <Face person={e.by} size={30} />}
              <div
                className={cn(
                  "max-w-[78%] rounded-[20px] px-4 py-2.5 [overflow-wrap:anywhere]",
                  mine ? "rounded-br-md bg-primary" : "rounded-bl-md bg-card",
                )}
              >
                {e.body}
                <span
                  className={cn(
                    "block text-sm",
                    mine ? "text-primary-label" : "text-muted-foreground",
                  )}
                >
                  {!mine && `${e.by.name}, `}
                  {formatAppDateTime(e.at)}
                </span>
                <McpSourceBadge client={e.viaMcpClient} className="mt-1 flex w-fit" />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
