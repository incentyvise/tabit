import { useState } from "react";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Face } from "@/components/face";
import { Row } from "@/components/rows";
import { ScreenFooter, SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import { Link, useParams } from "@/lib/navigation";
import { useTypingField } from "@/lib/open-keyboard";
import { TabScreen } from "../tab-screen";
import { useTab, type TabPerson } from "../use-tab";

export function TabMembersPage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const view = useTab(tabId);
  const [removing, setRemoving] = useState<TabPerson | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  async function remove() {
    if (!removing?.userId) return;
    setPending(true);
    const result = await api.tabs.removeMember(tabId, removing.userId);
    setPending(false);
    setAsking(false);
    if (result.success) toast.success(`${removing.name} removed`);
    else toast.error(result.error ?? "Couldn’t remove them");
  }

  return (
    <TabScreen
      view={view}
      title="Members"
      subtitle={view.title}
      backHref={`/tabs/${tabId}/manage`}
      footer={
        <ScreenFooter>
          <Button asChild size="lg">
            <Link to={`/tabs/${tabId}/invite`}>
              <UserPlus />
              Invite people
            </Link>
          </Button>
        </ScreenFooter>
      }
    >
      {(tab) => {
        const admins = new Set(tab.members.filter((m) => m.role === "owner").map((m) => m.userId));
        const memberIds = new Set(tab.members.map((m) => m.userId));
        const members = view.people.filter((p) => p.userId && memberIds.has(p.userId));
        const withoutAccount = view.people.filter((p) => !p.userId);
        return (
          <>
            <SectionTitle>In this tab</SectionTitle>
            {members.map((p) => (
              <Row
                key={p.participantId}
                className="px-1"
                icon={<Face person={p.person} size={44} />}
                title={
                  <>
                    {p.name}
                    {admins.has(p.userId!) && (
                      <span className="ml-2 rounded-full bg-quiet px-2 py-0.5 text-sm font-medium text-quiet-foreground">
                        Admin
                      </span>
                    )}
                  </>
                }
                subtitle={p.username && `@${p.username}`}
                right={
                  !p.isMe && (
                    <Button
                      variant="link"
                      size="inline"
                      className="font-medium text-muted-foreground"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => {
                        setRemoving(p);
                        setAsking(true);
                      }}
                    >
                      Remove
                    </Button>
                  )
                }
              />
            ))}

            {!tab.isDirect && (
              <>
                <SectionTitle>Without an account</SectionTitle>
                {withoutAccount.map((p) => (
                  <Row
                    key={p.participantId}
                    className="px-1"
                    icon={<Face person={p.person} size={44} />}
                    title={p.name}
                    subtitle="You can split with them already"
                    to={`/tabs/${tabId}/people/${p.participantId}`}
                    chevron
                  />
                ))}
                {withoutAccount.length === 0 && (
                  <p className="px-1 pb-2 text-muted-foreground">
                    Split with someone who isn’t on Tab yet. When they join, their expenses can
                    move to them.
                  </p>
                )}
                <AddByName tabId={tabId} />
              </>
            )}

            <ConfirmDialog
              open={asking}
              onOpenChange={setAsking}
              title={`Remove ${removing?.name} from ${tab.isDirect ? "this tab" : tab.name}?`}
              description="They lose access to the tab. Their past expenses stay. Invite links shared so far stop working."
              confirmLabel="Remove"
              pending={pending}
              onConfirm={() => void remove()}
            />
          </>
        );
      }}
    </TabScreen>
  );
}

function AddByName({ tabId }: { tabId: string }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useTypingField();
  const [adding, setAdding] = useState(false);

  async function add() {
    // Fix the name, or type the next one.
    inputRef.current?.focus();
    const displayName = name.trim();
    if (!displayName) {
      setError("Enter a name.");
      return;
    }
    setAdding(true);
    setError(null);
    const result = await api.tabs.createPlaceholder(tabId, displayName);
    setAdding(false);
    if (!result.success) {
      setError(result.error ?? "Couldn’t add them");
      return;
    }
    setName("");
    toast.success(`${displayName} added`);
  }

  return (
    <form
      className="mt-2"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          aria-label="Name of someone without an account"
          placeholder="Add someone by name"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={80}
          value={name}
          aria-invalid={!!error}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <Button type="submit" variant="quiet" className="h-[50px]" disabled={adding}>
          {adding ? <Spinner size="sm" /> : "Add"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="px-1 pt-1.5 text-sm text-danger-text">
          {error}
        </p>
      )}
    </form>
  );
}
