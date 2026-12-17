import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Home,
  Import,
  Loader2,
  Plane,
  Plus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import type { OnboardingIntent } from "models";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { friendsQuery, tabQuery } from "@/lib/queries";
import { FlowHeading, FlowShell } from "@/components/onboarding/flow-shell";
import { CurrencySelect } from "@/components/onboarding/currency-select";
import { SampleTab, TabPreview } from "@/components/onboarding/previews";
import { InviteShare } from "@/components/invite-share";
import { UserAvatar } from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CurrencyCode } from "shared";

const INTENTS: {
  value: Exclude<OnboardingIntent, "exploring">;
  icon: LucideIcon;
  title: string;
  detail: string;
}[] = [
  {
    value: "trip",
    icon: Plane,
    title: "A trip or event",
    detail: "Everyone pays for something, settle at the end",
  },
  {
    value: "home",
    icon: Home,
    title: "Home or flatmates",
    detail: "Rent, groceries and bills",
  },
  {
    value: "friend",
    icon: UserRound,
    title: "Things with one friend",
    detail: "A running tab between two people",
  },
  {
    value: "splitwise",
    icon: Import,
    title: "I'm moving from Splitwise",
    detail: "Bring your expenses over",
  },
];

export function IntentStep({
  currency,
  onPick,
}: {
  currency: string;
  onPick: (intent: OnboardingIntent) => void;
}) {
  return (
    <FlowShell
      progress={0.55}
      aside={<SampleTab currency={currency as CurrencyCode} />}
      footer={
        <Button
          variant="ghost"
          className="h-11 w-full"
          onClick={() => onPick("exploring")}
        >
          I'm just looking around
        </Button>
      }
    >
      <FlowHeading title="What are you splitting first?">
        You can always start more tabs later.
      </FlowHeading>
      <ul className="space-y-3">
        {INTENTS.map(({ value, icon: Icon, title, detail }) => (
          <li key={value}>
            <button
              type="button"
              onClick={() => onPick(value)}
              className="flex w-full items-center gap-4 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:bg-background"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <Icon className="size-5 text-primary" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{title}</span>
                <span className="block text-sm text-muted-foreground">
                  {detail}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </FlowShell>
  );
}

const TAB_COPY: Record<string, { title: string; ideas: string[] }> = {
  trip: {
    title: "Name your trip",
    ideas: ["Weekend trip", "Road trip", "Birthday"],
  },
  home: { title: "Name your home tab", ideas: ["Home", "Flat", "Groceries"] },
  splitwise: {
    title: "Which group are you bringing over?",
    ideas: ["Home", "Trip", "Friends"],
  },
};

export function TabStep({
  intent,
  defaultCurrency,
  userId,
  onBack,
  onSkip,
  onCreated,
}: {
  intent: OnboardingIntent;
  defaultCurrency: string;
  userId: string;
  onBack: () => void;
  onSkip: () => void;
  onCreated: (tab: { id: string; name: string }) => void;
}) {
  const copy = TAB_COPY[intent] ?? TAB_COPY.trip!;
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    setError(null);
    const result = await api.tabs.create(trimmed, currency);
    if (result.success && result.tabId) {
      onCreated({ id: result.tabId, name: trimmed });
      return;
    }
    setCreating(false);
    setError(result.success ? "Couldn't create the tab" : result.error);
  }

  return (
    <FlowShell
      progress={0.65}
      onBack={creating ? undefined : onBack}
      aside={<TabPreview name={name} people={[{ id: userId, label: "You" }]} />}
      footer={
        <>
          <Button
            type="submit"
            form="tab-form"
            className="h-12 w-full text-base"
            disabled={creating || !name.trim()}
          >
            {creating && <Loader2 className="animate-spin" />}
            {creating ? "Creating..." : "Create tab"}
          </Button>
          <Button
            variant="ghost"
            className="h-11 w-full"
            onClick={onSkip}
            disabled={creating}
          >
            Skip for now
          </Button>
        </>
      }
    >
      <FlowHeading title={copy.title}>
        {intent === "splitwise"
          ? "One Splitwise group becomes one tab. Once your friends have joined, you'll import the group's CSV file."
          : "Everyone you add to the tab sees its expenses and balances."}
      </FlowHeading>
      <form
        id="tab-form"
        onSubmit={(e) => {
          e.preventDefault();
          void handleCreate();
        }}
        className="space-y-5"
      >
        <div className="space-y-2">
          <Label htmlFor="tab-name">Tab name</Label>
          <Input
            id="tab-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={intent === "trip" ? "Goa Trip" : copy.ideas[0]}
            autoFocus
            autoComplete="off"
            maxLength={100}
            disabled={creating}
            className="h-12"
          />
          <div className="flex flex-wrap gap-2 pt-1">
            {copy.ideas.map((idea) => (
              <Button
                key={idea}
                type="button"
                variant="secondary"
                className="h-9 rounded-full"
                onClick={() => setName(idea)}
                disabled={creating}
              >
                {idea}
              </Button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="tab-currency">Currency</Label>
          <CurrencySelect
            id="tab-currency"
            value={currency}
            onChange={setCurrency}
            disabled={creating}
          />
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </form>
    </FlowShell>
  );
}

type FoundUser = { id: string; username: string | null; name: string | null };

export function PeopleStep({
  tab,
  intent,
  userId,
  onDone,
}: {
  tab: { id: string; name: string };
  intent: OnboardingIntent;
  userId: string;
  onDone: (addedSomeone: boolean) => void;
}) {
  const { data: liveTab } = useQuery(tabQuery(tab.id));
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundUser[]>([]);
  const [invited, setInvited] = useState<FoundUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const typedName = query.trim().replace(/^@/, "");
  const joinedIds = useMemo(
    () => new Set(liveTab?.members.map((m) => m.userId) ?? []),
    [liveTab?.members],
  );

  useEffect(() => {
    setFound([]);
    if (typedName.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await api.friends.search(typedName, {
        includeFriends: true,
      });
      if (!cancelled && result.success) setFound(result.users.slice(0, 3));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [typedName]);

  const results = found.filter(
    (u) => !joinedIds.has(u.id) && !invited.some((i) => i.id === u.id),
  );

  async function addByName() {
    if (!typedName || busy) return;
    setBusy(true);
    setError(null);
    const result = await api.tabs.createPlaceholder(tab.id, typedName);
    setBusy(false);
    if (result.success) setQuery("");
    else setError(result.error);
  }

  async function inviteUser(user: FoundUser) {
    if (!user.username || busy) return;
    setBusy(true);
    setError(null);
    const result = await api.tabInvites.sendRequest(tab.id, user.username);
    setBusy(false);
    if (result.success) {
      setInvited((prev) => [...prev, user]);
      setQuery("");
    } else {
      setError(result.error);
    }
  }

  const people: { id: string; label: string; note?: string }[] = [
    { id: userId, label: "You" },
    ...(liveTab?.participants ?? [])
      .filter((p) => p.userId !== userId)
      .map((p) => ({
        id: p.userId ?? p.id,
        label: p.displayName,
        note: p.kind === "placeholder" ? "by name" : "joined",
      })),
    ...invited
      .filter((u) => !joinedIds.has(u.id))
      .map((u) => ({
        id: u.id,
        label: u.name ?? `@${u.username}`,
        note: "invited",
      })),
  ];
  const others = people.slice(1);

  return (
    <FlowShell
      progress={0.75}
      aside={<TabPreview name={tab.name} people={people} />}
      footer={
        // Sharing is the main thing to do here until someone is in.
        <Button
          variant={others.length > 0 ? "default" : "ghost"}
          className="h-12 w-full text-base"
          onClick={() => onDone(others.length > 0)}
        >
          {others.length > 0 ? "Continue" : "Continue, I'll invite them later"}
        </Button>
      }
    >
      <FlowHeading
        title={<span className="line-clamp-3">Who's in {tab.name}?</span>}
      >
        {intent === "splitwise"
          ? "Share the link with the group. Importing matches each person to someone who has joined, so get them in first."
          : "Share one link with the whole group. It works for everyone you send it to."}
      </FlowHeading>
      {/* Above the code, so people are seen joining. Wider screens list them beside the form. */}
      {others.length > 0 && (
        <ul className="mb-6 flex flex-wrap gap-2 md:hidden" aria-label="Added so far">
          {others.map((p) => (
            <li
              key={p.id}
              className="flex min-w-0 items-center gap-2 rounded-full border border-border py-1.5 pl-1.5 pr-3 text-sm"
            >
              <UserAvatar userId={p.id} size="sm" />
              <span className="truncate">{p.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {p.note}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* Phones: make room for the matches while typing, above the keyboard. */}
      <div className={cn("mb-6 border-b border-border pb-6", typedName && "max-md:hidden")}>
        <InviteShare kind="tab" tabId={tab.id} tabName={tab.name} />
      </div>
      <div className="space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addByName();
          }}
          className="space-y-2"
        >
          <Label htmlFor="person">Or add someone by name or username</Label>
          <Input
            id="person"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sam"
            autoComplete="off"
            maxLength={80}
            className="h-12"
          />
        </form>
        {typedName && (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {results.map((u) => (
              <li key={u.id}>
                <PersonButton
                  onClick={() => void inviteUser(u)}
                  disabled={busy}
                  avatarId={u.id}
                  label={u.name ?? `@${u.username}`}
                  detail={`@${u.username}`}
                  action="Invite"
                />
              </li>
            ))}
            <li>
              <PersonButton
                onClick={() => void addByName()}
                disabled={busy}
                label={`Add "${typedName}" by name`}
                detail="No account needed. They can join later."
                action="Add"
              />
            </li>
          </ul>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>
    </FlowShell>
  );
}

function PersonButton({
  avatarId,
  label,
  detail,
  action,
  disabled,
  onClick,
}: {
  avatarId?: string;
  label: string;
  detail: string;
  action: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-50"
    >
      {avatarId ? (
        <UserAvatar userId={avatarId} />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <Plus className="size-4 text-primary" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {detail}
        </span>
      </span>
      <span className="text-sm font-medium text-primary">{action}</span>
    </button>
  );
}

export function FriendStep({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: (addedSomeone: boolean) => void;
}) {
  // Refreshed by the realtime notification when someone uses the link.
  const { data: friends } = useQuery(friendsQuery());
  const friend = friends?.[0]?.friend;
  const name = friend?.name ?? friend?.username;

  return (
    <FlowShell
      progress={0.75}
      onBack={onBack}
      aside={
        <div className="space-y-3 text-sm text-muted-foreground">
          <p className="text-base font-medium text-foreground">
            Sitting next to them?
          </p>
          <p>
            Have them point their phone's camera at the code. They'll sign up
            and you'll be connected.
          </p>
        </div>
      }
      footer={
        <Button
          variant={friend ? "default" : "ghost"}
          className="h-12 w-full text-base"
          onClick={() => onDone(!!friend)}
        >
          {friend ? "Continue" : "Continue, I'll share it later"}
        </Button>
      }
    >
      <FlowHeading title={friend ? `${name} is in` : "Send your friend this link"}>
        {friend
          ? "You're connected and can start adding expenses."
          : "When they open it, you'll be connected and share a running tab."}
      </FlowHeading>
      <InviteShare kind="friend" />
    </FlowShell>
  );
}
