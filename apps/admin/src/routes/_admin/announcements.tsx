import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Save, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtNumber } from "@/lib/format";
import { ErrorState, LoadingBlock, PageHeader, Section, Time } from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_admin/announcements")({
  component: AnnouncementsPage,
});

type Overview = Awaited<ReturnType<typeof adminRpc.announcements.overview>>;
type Announcement = Overview["changes"][number];

const people = (n: number) => `${fmtNumber(n)} ${n === 1 ? "person" : "people"}`;

function AnnouncementsPage() {
  const query = useQuery(orpc.announcements.overview.queryOptions());
  const [chosen, setChosen] = useState<string>();
  const header = (
    <PageHeader
      title="Announcements"
      description="Every change is in What’s new anyway. This adds a card on everyone’s Tabs page and, if you like, a notification."
    />
  );
  if (!query.data) {
    return (
      <>
        {header}
        {query.isError ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <LoadingBlock />}
      </>
    );
  }

  const { changes, notifyBlocked } = query.data;
  const open = changes.filter((c) => c.status !== "published");
  const published = changes
    .filter((c) => c.status === "published")
    .sort((a, b) => Number(b.publishedAt) - Number(a.publishedAt));
  // Drafts come first, so one written in Claude is ready to go.
  const current = open.find((c) => c.changeId === chosen) ?? open[0];

  return (
    <>
      {header}
      <div className="space-y-4">
        <Section title="New announcement">
          {current ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="change">Change</Label>
                <Select value={current.changeId} onValueChange={setChosen}>
                  <SelectTrigger id="change">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {open.map((c) => (
                      <SelectItem key={c.changeId} value={c.changeId}>
                        {c.changeTitle}
                        {c.status === "draft" && " (draft)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Editor key={current.changeId} change={current} notifyBlocked={notifyBlocked} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Every recent change has been announced.</p>
          )}
        </Section>

        <Section title="Published" flush>
          <DataTable
            rows={published}
            rowKey={(a) => a.changeId}
            empty="Nothing yet."
            columns={[
              {
                key: "what",
                header: "Announcement",
                cell: (a) => (
                  <>
                    <div className="font-medium">New: {a.name}</div>
                    <div className="text-xs text-muted-foreground">{a.text}</div>
                  </>
                ),
              },
              {
                key: "to",
                header: "Notified",
                cell: (a) => (a.recipients === null ? "Card only" : people(a.recipients)),
                className: "whitespace-nowrap",
              },
              {
                key: "at",
                header: "Published",
                cell: (a) => <Time value={a.publishedAt} className="text-muted-foreground" />,
              },
            ]}
          />
        </Section>
      </div>
    </>
  );
}

function Editor({ change, notifyBlocked }: { change: Announcement; notifyBlocked: string | null }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(change.name);
  const [text, setText] = useState(change.text);
  const [wantsPush, setWantsPush] = useState(true);
  const notify = wantsPush && notifyBlocked === null;
  const words = { changeId: change.changeId, name, text };
  const incomplete = !name.trim() || !text.trim();
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.announcements.key() });

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      toast.success(done);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function publish() {
    try {
      const { recipients } = await adminRpc.announcements.publish({ ...words, notify });
      toast.success(
        recipients === null ? "The card is live" : `The card is live. Notifying ${people(recipients)}`,
      );
    } finally {
      await refresh();
    }
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">What’s new, in a few words</Label>
            <Input id="name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="text">One sentence for the notification</Label>
            <Textarea
              id="text"
              rows={2}
              value={text}
              maxLength={110}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-3">
          <Preview label="Notification">
            <div className="font-semibold">New in Tab: {name}</div>
            <div className="text-muted-foreground">{text}</div>
          </Preview>
          <Preview label="Card">
            <div className="font-semibold">New: {name}</div>
            <div className="text-muted-foreground">See what changed</div>
          </Preview>
        </div>
      </div>

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          checked={notify}
          disabled={notifyBlocked !== null}
          onChange={(e) => setWantsPush(e.target.checked)}
        />
        <span>
          Send a notification too
          <span className="block text-muted-foreground">
            {notifyBlocked ??
              `${people(change.reach)} would get it, between 10:00 and 20:00 where they are`}
          </span>
        </span>
      </label>

      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          disabled={incomplete}
          title={notify ? `Publish and notify ${people(change.reach)}?` : "Publish the card?"}
          description={
            <>
              <p className="font-medium text-foreground">New in Tab: {name}</p>
              {notify && <p>{text}</p>}
              <p className="mt-3">You can’t change it or take it back afterwards.</p>
            </>
          }
          confirmLabel="Publish"
          onConfirm={publish}
        >
          <Megaphone /> Publish
        </ConfirmButton>
        <Button
          variant="quiet"
          disabled={incomplete}
          onClick={() =>
            void run(() => adminRpc.announcements.sendTest(words), "Test sent to your devices")
          }
        >
          <Smartphone /> Send me a test
        </Button>
        <Button
          variant="ghost"
          disabled={incomplete}
          onClick={() => void run(() => adminRpc.announcements.saveDraft(words), "Draft saved")}
        >
          <Save /> Save draft
        </Button>
      </div>
    </>
  );
}

function Preview({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium">{label}</div>
      <div className="rounded-xl bg-field px-3 py-2 text-sm">{children}</div>
    </div>
  );
}
