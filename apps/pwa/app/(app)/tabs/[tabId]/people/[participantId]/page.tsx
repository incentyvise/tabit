import { useEffect, useState } from "react";
import { UserX } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { Face } from "@/components/face";
import { SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import { useGoBack, useParams } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { TabScreen } from "../../tab-screen";
import { useTab, type TabPerson } from "../../use-tab";

/** Someone added by name: rename them, or merge them once they have an account. */
export function PersonWithoutAccountPage() {
  const { tabId = "", participantId = "" } = useParams<{
    tabId: string;
    participantId: string;
  }>();
  const view = useTab(tabId);
  const person = view.people.find((p) => p.participantId === participantId && !p.userId);
  const membersHref = `/tabs/${tabId}/members`;

  return (
    <TabScreen
      view={view}
      title={person?.name ?? "Person"}
      subtitle="Added by name, gets no notifications"
      backHref={membersHref}
      close
    >
      {(tab) =>
        person ? (
          <>
            <Rename key={person.name} tabId={tabId} person={person} />
            <Merge
              tabId={tabId}
              person={person}
              membersHref={membersHref}
              canMerge={tab.members.some((m) => m.userId === view.userId && m.role === "owner")}
              targets={view.people.filter((p) => tab.members.some((m) => m.userId === p.userId))}
            />
          </>
        ) : (
          <EmptyState icon={UserX} title="They’re not in this list any more">
            Someone may have merged them with a member.
          </EmptyState>
        )
      }
    </TabScreen>
  );
}

function Rename({ tabId, person }: { tabId: string; person: TabPerson }) {
  const [name, setName] = useState(person.name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const next = name.trim();
    if (!next) {
      setError("Enter a name.");
      return;
    }
    setSaving(true);
    setError(null);
    const result = await api.tabs.renamePlaceholder(tabId, person.participantId, next);
    setSaving(false);
    if (result.success) toast.success("Renamed");
    else setError(result.error ?? "Couldn’t rename them");
  }

  return (
    <form
      className="pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Label htmlFor="person-name">Name</Label>
      <Input
        id="person-name"
        autoComplete="off"
        enterKeyHint="done"
        maxLength={80}
        value={name}
        aria-invalid={!!error}
        onChange={(e) => setName(e.target.value)}
      />
      {error && (
        <p role="alert" className="px-1 pt-1.5 text-sm text-danger-text">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="quiet"
        className="mt-3 w-full"
        disabled={saving || name.trim() === person.name}
      >
        {saving && <Spinner size="sm" />}
        Save name
      </Button>
    </form>
  );
}

function Merge({
  tabId,
  person,
  targets,
  canMerge,
  membersHref,
}: {
  tabId: string;
  person: TabPerson;
  targets: TabPerson[];
  canMerge: boolean;
  membersHref: string;
}) {
  const goBack = useGoBack();
  const [targetId, setTargetId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [merging, setMerging] = useState(false);
  const target = targets.find((p) => p.userId === targetId);
  const targetName = target?.isMe ? "you" : target?.name;

  useEffect(() => setProblem(null), [targetId]);

  async function merge() {
    if (!target?.userId) return;
    setMerging(true);
    const result = await api.tabs.mergePlaceholder(tabId, person.participantId, target.userId);
    setMerging(false);
    setAsking(false);
    if (!result.success) {
      setProblem(result.error ?? "Couldn’t merge them");
      return;
    }
    toast.success(`${person.name} is now ${targetName}`);
    goBack(membersHref);
  }

  return (
    <>
      <SectionTitle className="pt-7">Has {person.name} joined? Merge them</SectionTitle>
      {canMerge ? (
        <>
          <div role="group" aria-label={`Who is ${person.name}?`} className="grid grid-cols-3 gap-x-2 gap-y-3 pt-1.5">
            {targets.map((p) => (
              <button
                key={p.participantId}
                type="button"
                aria-pressed={p.userId === targetId}
                onClick={() => setTargetId(p.userId)}
                className="group grid min-w-0 justify-items-center gap-1.5 rounded-2xl py-1 font-medium focus-visible:outline-2 focus-visible:outline-link"
              >
                <Face
                  person={p.person}
                  size={60}
                  className={cn(
                    "rounded-full ring-offset-3 ring-offset-background",
                    p.userId === targetId ? "ring-3 ring-primary" : "opacity-60",
                  )}
                />
                <span className="max-w-full truncate">{p.name}</span>
              </button>
            ))}
          </div>
          <p className="pt-3 text-center text-sm text-muted-foreground">
            {person.name}’s expenses and balance move to the person you pick.
          </p>
          {problem && (
            <p role="alert" className="pt-2 text-center text-danger-text">
              {problem}
            </p>
          )}
          <Button
            variant="destructive"
            size="lg"
            className="mt-4 w-full"
            onClick={() =>
              target ? setAsking(true) : setProblem(`Pick who ${person.name} is first.`)
            }
          >
            Merge permanently
          </Button>
          <ConfirmDialog
            open={asking}
            onOpenChange={setAsking}
            title={`Merge ${person.name} with ${targetName ?? ""}?`}
            description={`Everything ${person.name} paid or owes in this tab moves over, repeats included. This can’t be undone.`}
            confirmLabel="Merge permanently"
            pending={merging}
            onConfirm={() => void merge()}
          />
        </>
      ) : (
        <p className="px-1 text-muted-foreground">
          The admin of this tab can move {person.name}’s expenses to the account they join with.
        </p>
      )}
    </>
  );
}
