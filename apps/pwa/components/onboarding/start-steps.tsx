import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banknote, House, Search, Tent, Upload, User, type LucideIcon } from "lucide-react";
import type { OnboardingIntent } from "models";
import { chipClass } from "@/components/choice";
import { CurrencyPicker } from "@/components/currency-picker";
import { Face, type Person } from "@/components/face";
import { InviteShare } from "@/components/invite-share";
import { FlowError, FlowShell } from "@/components/onboarding/flow-shell";
import { RowCard, SettingRow } from "@/components/rows";
import { SectionTitle } from "@/components/screen";
import { useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api-client";
import { openKeyboard, SERVER_MS, takeOverFocus, useTypingField } from "@/lib/open-keyboard";
import { friendsQuery, tabQuery } from "@/lib/queries";
import { useUserSearch, type FoundUser } from "@/lib/use-user-search";

const INTENTS: {
  value: OnboardingIntent;
  icon: LucideIcon;
  title: string;
  detail: string;
}[] = [
  {
    value: "trip",
    icon: Tent,
    title: "A trip",
    detail: "A weekend, a holiday, a festival",
  },
  {
    value: "home",
    icon: House,
    title: "A home",
    detail: "Rent, bills and groceries",
  },
  {
    value: "friend",
    icon: User,
    title: "Things with one friend",
    detail: "Just the two of you",
  },
  {
    value: "splitwise",
    icon: Upload,
    title: "I’m moving from Splitwise",
    detail: "Bring a group’s expenses along",
  },
  {
    value: "exploring",
    icon: Search,
    title: "Just looking around",
    detail: "You can start a tab later",
  },
];

export function IntentStep({ onPick }: { onPick: (intent: OnboardingIntent) => void }) {
  return (
    <FlowShell progress={0.5} title="What are you splitting first?">
      <div className="divide-y divide-border pt-4">
        {INTENTS.map(({ value, icon, title, detail }) => (
          <SettingRow
            key={value}
            icon={icon}
            label={<span className="text-[17px] font-medium">{title}</span>}
            description={detail}
            className="min-h-[72px]"
            onClick={() => onPick(value)}
          />
        ))}
      </div>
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
  onBack,
  onSkip,
  onCreated,
}: {
  intent: OnboardingIntent;
  defaultCurrency: string;
  onBack: () => void;
  onSkip: () => void;
  onCreated: (tab: { id: string; name: string }) => void;
}) {
  const copy = TAB_COPY[intent] ?? TAB_COPY.trip!;
  const [name, setName] = useState("");
  const nameRef = useTypingField();
  const [currency, setCurrency] = useState(defaultCurrency);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currencySheet = useSheet("currency");

  async function handleCreate() {
    if (creating) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give it a name first.");
      nameRef.current?.focus();
      return;
    }
    // People are typed next.
    openKeyboard(SERVER_MS);
    setCreating(true);
    setError(null);
    const result = await api.tabs.create(trimmed, currency);
    if (result.success && result.tabId) {
      onCreated({ id: result.tabId, name: trimmed });
      return;
    }
    if (nameRef.current) takeOverFocus(nameRef.current);
    setCreating(false);
    setError(result.success ? "Couldn’t create the tab. Try again." : result.error);
  }

  return (
    <FlowShell
      progress={0.6}
      onBack={creating ? undefined : onBack}
      title={copy.title}
      intro={
        intent === "splitwise"
          ? "One Splitwise group becomes one tab. You’ll bring its CSV file next, and nobody has to join first."
          : undefined
      }
      footer={
        <div className="flex gap-2.5 *:flex-1">
          <Button size="lg" variant="quiet" onClick={onSkip} disabled={creating}>
            Skip
          </Button>
          <Button size="lg" type="submit" form="tab-form" disabled={creating}>
            {creating ? "Creating…" : "Create tab"}
          </Button>
        </div>
      }
    >
      <form
        id="tab-form"
        noValidate
        className="pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          void handleCreate();
        }}
      >
        <Label htmlFor="tab-name">Tab name</Label>
        <Input
          ref={nameRef}
          id="tab-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          placeholder={copy.ideas[0]}
          autoComplete="off"
          enterKeyHint="go"
          maxLength={100}
          readOnly={creating}
          aria-invalid={!!error}
        />
        <FlowError>{error}</FlowError>
        <div className="flex flex-wrap gap-2 pt-3">
          {copy.ideas.map((idea) => (
            <button
              key={idea}
              type="button"
              className={chipClass}
              onClick={() => {
                setName(idea);
                setError(null);
              }}
              disabled={creating}
            >
              {idea}
            </button>
          ))}
        </div>
        <RowCard className="mt-4">
          <SettingRow
            icon={Banknote}
            label="Currency"
            value={currency}
            disabled={creating}
            onClick={currencySheet.show}
          />
        </RowCard>
      </form>
      <CurrencyPicker sheet={currencySheet} value={currency} onChange={setCurrency} />
    </FlowShell>
  );
}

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
  const inputRef = useTypingField();
  const [invited, setInvited] = useState<FoundUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const typedName = query.trim().replace(/^@/, "");
  const joinedIds = new Set(liveTab?.members.map((m) => m.userId));
  const found = useUserSearch(typedName, { includeFriends: true });
  const results = (found?.users ?? [])
    .filter((u) => !joinedIds.has(u.id) && !invited.some((i) => i.id === u.id))
    .slice(0, 3);

  async function addByName() {
    if (busy) return;
    inputRef.current?.focus();
    if (!typedName) {
      setError("Type a username or a name first.");
      return;
    }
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

  const people: (Person & { name: string; note: string })[] = [
    ...(liveTab?.participants ?? [])
      .filter((p) => p.userId !== userId)
      .map((p) => ({
        id: p.userId ?? p.id,
        name: p.displayName,
        placeholder: p.kind === "placeholder",
        note: p.kind === "placeholder" ? "No account" : "Joined",
      })),
    ...invited
      .filter((u) => !joinedIds.has(u.id))
      .map((u) => ({ id: u.id, name: u.name ?? `@${u.username}`, note: "Invited" })),
  ];

  return (
    <FlowShell
      progress={0.7}
      title={`Who’s in ${tab.name}?`}
      intro={
        intent === "splitwise"
          ? "Add people now or later. Anyone who isn’t here yet comes along with the import."
          : "Add people now or later."
      }
      footer={
        <Button
          size="lg"
          variant={people.length > 0 ? "default" : "quiet"}
          onClick={() => onDone(people.length > 0)}
        >
          {people.length > 0 ? "Continue" : "I’ll do this later"}
        </Button>
      }
    >
      <form
        className="flex gap-2.5 pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          void addByName();
        }}
      >
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setError(null);
          }}
          aria-label="Username, or just a name"
          placeholder="Username, or just a name"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="done"
          maxLength={80}
        />
        <Button type="submit" variant="quiet" className="h-[50px]" disabled={busy}>
          Add
        </Button>
      </form>
      <FlowError>{error}</FlowError>
      <div aria-live="polite">
        {results.map((u) => (
          <SettingRow
            key={u.id}
            icon={<Face person={{ id: u.id }} size={40} />}
            label={u.name ?? `@${u.username}`}
            description={`@${u.username}`}
            value={<span className="font-semibold text-link">Invite</span>}
            chevron={false}
            disabled={busy}
            onClick={() => void inviteUser(u)}
          />
        ))}
        {typedName && (
          <p className="px-1 pt-2 text-sm text-muted-foreground">
            Add puts “{typedName}” in the tab without an account. They can join later.
          </p>
        )}
      </div>
      {people.length > 0 && (
        <ul className="flex flex-wrap gap-2 pt-4" aria-label="Added so far">
          {people.map((p) => (
            <li
              key={p.id}
              className="flex min-w-0 items-center gap-2 rounded-full bg-card py-1.5 pl-1.5 pr-3.5"
            >
              <Face person={p} size={32} />
              <span className="truncate font-medium">{p.name}</span>
              <span className="shrink-0 text-sm text-muted-foreground">{p.note}</span>
            </li>
          ))}
        </ul>
      )}
      <SectionTitle className="pt-6">Or send everyone one link</SectionTitle>
      <InviteShare kind="tab" tabId={tab.id} tabName={tab.name} />
    </FlowShell>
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

  return (
    <FlowShell
      progress={0.7}
      onBack={onBack}
      title={
        friend
          ? `${friend.name ?? friend.username} is in`
          : "Send your friend this link"
      }
      intro={
        friend
          ? "You’re connected and can start adding expenses."
          : "When they open it, you’re connected and share a tab. Sitting together? Let them scan the code."
      }
      footer={
        <Button
          size="lg"
          variant={friend ? "default" : "quiet"}
          onClick={() => onDone(!!friend)}
        >
          {friend ? "Continue" : "I’ll do this later"}
        </Button>
      }
    >
      {friend ? (
        <Face person={{ id: friend.id }} size={128} className="mx-auto mt-10" />
      ) : (
        <div className="pt-6">
          <InviteShare kind="friend" />
        </div>
      )}
    </FlowShell>
  );
}
