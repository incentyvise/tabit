import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { StickyNote, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminRpc, orpc } from "@/lib/orpc";
import { logColumns } from "@/components/ledger";
import { Section, Time } from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

type Target = { targetType: "user" | "tab"; targetId: string };

/** Notes other admins see, kept in the admin log. */
export function Notes({ targetType, targetId }: Target) {
  const queryClient = useQueryClient();
  const query = useQuery(orpc.log.list.queryOptions({ input: { targetType, targetId, action: "note", limit: 50 } }));
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.log.key() });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const notes = query.data?.items ?? [];

  async function add() {
    if (!draft.trim() || busy) return;
    setBusy(true);
    try {
      await adminRpc.notes.add({ targetType, targetId, note: draft });
      setDraft("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Notes" description="Only admins see these.">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Textarea
          aria-label="New note"
          placeholder="What should the next admin know?"
          value={draft}
          maxLength={2000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void add();
            }
          }}
        />
        <Button type="submit" size="sm" variant="quiet" disabled={busy || !draft.trim()}>
          <StickyNote /> Add note
        </Button>
      </form>
      {query.isPending && <Skeleton className="mt-4 h-10" />}
      {query.isError && <p className="mt-4 text-sm text-danger-text">Notes didn’t load: {query.error.message}</p>}
      {notes.length > 0 && (
        <ul className="mt-4 divide-y divide-border-subtle border-t border-border-subtle">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words">{String(n.details?.note ?? "")}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {n.adminEmail} · <Time value={n.createdAt} />
                </p>
              </div>
              <ConfirmButton
                variant="ghost"
                size="icon-sm"
                aria-label="Delete note"
                title="Delete this note?"
                description="It is removed for every admin."
                confirmLabel="Delete"
                destructive
                onConfirm={async () => {
                  await adminRpc.notes.remove({ id: n.id });
                  await refresh();
                }}
              >
                <Trash2 />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Everything admins did to this person or tab. */
export function AdminHistory({ targetType, targetId }: Target) {
  const query = useQuery(orpc.log.list.queryOptions({ input: { targetType, targetId, limit: 50 } }));
  return (
    <Section title="Admin history" description="What admins did here." flush>
      <DataTable
        rows={query.data?.items}
        loading={query.isPending}
        rowKey={(l) => l.id}
        columns={logColumns({ target: false })}
        empty={query.isError ? `This didn’t load: ${query.error.message}` : "No admin has changed anything here."}
      />
    </Section>
  );
}
