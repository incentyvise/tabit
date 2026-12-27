import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { ErrorState, LoadingBlock, PageHeader, Pill, Section } from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_admin/announcements")({
  component: AnnouncementsPage,
});

const people = (n: number | null) => `${fmtNumber(n ?? 0)} ${n === 1 ? "person" : "people"}`;

function AnnouncementsPage() {
  const queryClient = useQueryClient();
  const query = useQuery(orpc.announcements.list.queryOptions());
  if (query.isError) return <ErrorState error={query.error} />;
  if (!query.data) return <LoadingBlock rows={3} />;

  async function sendTest(changeId: string) {
    try {
      await adminRpc.announcements.sendTest({ changeId });
      toast.success("Test sent to your devices");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function send(changeId: string) {
    try {
      const { recipients } = await adminRpc.announcements.send({ changeId });
      toast.success(`On its way to ${people(recipients)}`);
    } finally {
      await queryClient.invalidateQueries({ queryKey: orpc.announcements.key() });
    }
  }

  return (
    <>
      <PageHeader
        title="Announcements"
        description="Notify people about a big new feature. The words come from the changelog in the code."
      />
      <div className="space-y-4">
        {query.data.length === 0 && (
          <p className="text-sm text-muted-foreground">No change has been marked as big yet.</p>
        )}
        {query.data.map((a) => (
          <Section
            key={a.changeId}
            title={a.title}
            description={a.body}
            actions={
              a.sentAt ? (
                <Pill tone="positive">Sent to {people(a.recipients)}</Pill>
              ) : (
                <>
                  <Button variant="outline" size="sm" onClick={() => void sendTest(a.changeId)}>
                    <Smartphone /> Send me a test
                  </Button>
                  <ConfirmButton
                    size="sm"
                    disabled={a.blocked !== null}
                    title={`Notify ${people(a.recipients)}?`}
                    description={
                      <>
                        <p className="font-medium text-foreground">{a.title}</p>
                        <p>{a.body}</p>
                        <p className="mt-3">
                          It arrives between 10:00 and 20:00 where they are. You can’t take it back,
                          and the next one has to wait 28 days.
                        </p>
                      </>
                    }
                    confirmLabel="Send"
                    onConfirm={() => send(a.changeId)}
                  >
                    <Send /> Send{a.blocked === null && ` to ${people(a.recipients)}`}
                  </ConfirmButton>
                </>
              )
            }
          >
            <p className="text-sm text-muted-foreground">
              {a.sentAt
                ? `Sent ${fmtDateTime(a.sentAt)}`
                : (a.blocked ??
                  "Goes to everyone with notifications on who hasn’t seen it yet and didn’t turn these off.")}
            </p>
          </Section>
        ))}
      </div>
    </>
  );
}
