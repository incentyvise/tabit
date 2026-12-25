import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Repeat2, Search, SearchX, X } from "lucide-react";
import type { RecurringSchedule } from "models";
import useInfiniteScroll from "react-infinite-scroll-hook";
import { ActivityRow } from "@/app/(app)/activity/activity-row";
import { usePendingRequests } from "@/app/(app)/activity/requests";
import { useHome } from "@/app/(app)/home/use-home";
import { EmptyState } from "@/components/empty-state";
import { Face, FaceGroup } from "@/components/face";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorInline } from "@/components/query-error";
import { IconBubble, Row, SignedAmount } from "@/components/rows";
import { IconButton, Screen, SectionTitle } from "@/components/screen";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { ActivityItem } from "@/lib/domain-types";
import { formatAmount } from "@/lib/format-amount";
import {
  rememberedQuery,
  SEARCH_INPUT_ID,
  searchItems,
  searchTabs,
  takeOverFocus,
  toWords,
} from "@/lib/global-search";
import { sortHomeItems, type HomeItem } from "@/lib/home-balances";
import { searchDirectoryQuery, searchEntriesQuery } from "@/lib/queries";
import { scheduleLabel } from "@/lib/repeat";
import { useExportData } from "@/lib/use-export-data";
import { useOnlineStatus } from "@/lib/use-online-status";
import { SHORTCUTS, type Shortcut } from "./shortcuts";

const RECENT_TABS = 4;
/** More than this in a section is behind "Show all". */
const SECTION_SIZE = 5;

export function SearchPage() {
  const [text, setText] = useState(rememberedQuery.get);
  const [settled, setSettled] = useState(() => text.trim());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    rememberedQuery.set(text);
    const timer = window.setTimeout(() => setSettled(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  useLayoutEffect(() => {
    if (inputRef.current) takeOverFocus(inputRef.current);
  }, []);

  const searching = toWords(text).length > 0;

  return (
    <Screen
      className="pb-6"
      bodyProps={{
        // Scrolling the results puts the keyboard away.
        onTouchMove: () => inputRef.current?.blur(),
      }}
      header={
        <header className="flex min-h-[62px] shrink-0 items-center px-4">
          <h1 className="sr-only">Search</h1>
          <div role="search" className="relative flex-1">
            <Search
              size={20}
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              id={SEARCH_INPUT_ID}
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
              aria-label="Search everything"
              placeholder="Search everything"
              className="h-[48px] rounded-full pl-11 pr-12 [&::-webkit-search-cancel-button]:hidden"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            {text && (
              <IconButton
                label="Clear"
                className="absolute right-0.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                onClick={() => {
                  setText("");
                  setSettled("");
                  inputRef.current?.focus();
                }}
              >
                <X />
              </IconButton>
            )}
          </div>
        </header>
      }
    >
      {searching ? <Results text={text} query={settled} /> : <Start />}
    </Screen>
  );
}

/** Before typing: where you were last, and everything you can open. */
function Start() {
  const home = useHome();
  const recent = useMemo(
    () => sortHomeItems(home.items, "recent").slice(0, RECENT_TABS),
    [home.items],
  );
  return (
    <>
      <p className="px-5 pt-1 text-sm text-muted-foreground">
        Expenses, payments, amounts, people, tabs and settings.
      </p>
      {recent.length > 0 && (
        <Section title="Recent tabs">{recent.map(renderTab)}</Section>
      )}
      <Section title="Settings and shortcuts">
        <Shortcuts items={SHORTCUTS} />
      </Section>
    </>
  );
}

function Results({ text, query }: { text: string; query: string }) {
  const home = useHome();
  const online = useOnlineStatus();
  const { requests } = usePendingRequests();
  const directory = useQuery({
    ...searchDirectoryQuery(query),
    placeholderData: keepPreviousData,
  });
  const entries = useInfiniteQuery({
    ...searchEntriesQuery(query),
    placeholderData: keepPreviousData,
  });

  // On this device, so these follow every letter.
  const tabs = useMemo(
    () => searchTabs(sortHomeItems(home.items, "recent"), text),
    [home.items, text],
  );
  const waiting = searchItems(requests, text, (r) => [r.name, r.username, r.tabName]);
  const shortcuts = searchItems(SHORTCUTS, text, (s) => [s.title, s.keywords]);

  const people = useMemo(() => {
    const friends = new Set(
      home.items.filter((i) => i.username !== undefined).flatMap((i) => i.people.map((p) => p.id)),
    );
    const groups = new Map<string, { person: DirectoryPerson; tabs: string[] }>();
    for (const person of directory.data?.people ?? []) {
      if (person.userId && friends.has(person.userId)) continue;
      const key = person.userId ?? person.participantId;
      const group = groups.get(key);
      if (group) group.tabs.push(person.tabName);
      else groups.set(key, { person, tabs: [person.tabName] });
    }
    return [...groups.values()];
  }, [directory.data, home.items]);
  const repeating = directory.data?.repeating ?? [];

  const items = useMemo(() => {
    const byKey = new Map(
      (entries.data?.pages ?? [])
        .flatMap((p) => p.items as ActivityItem[])
        .map((item) => [`${item.type}:${item.id}`, item]),
    );
    return [...byKey.entries()];
  }, [entries.data]);
  const total = entries.data?.pages[0]?.total ?? 0;

  const [sentinelRef] = useInfiniteScroll({
    loading: entries.isFetchingNextPage,
    hasNextPage: entries.hasNextPage,
    onLoadMore: () => void entries.fetchNextPage(),
    // Wait for a manual retry, or a visible sentinel would refire forever.
    disabled: entries.isFetchNextPageError || entries.isPlaceholderData,
    rootMargin: "0px 0px 400px 0px",
  });

  const failed = entries.isError || directory.isError;
  const outdated = text.trim() !== query || entries.isPlaceholderData || directory.isPlaceholderData;
  const waitingForServer = online && !failed && (outdated || entries.isPending || directory.isPending);
  const nothing =
    tabs.length + waiting.length + shortcuts.length + people.length + repeating.length + items.length === 0;

  const retry = () => {
    if (entries.isFetchNextPageError) void entries.fetchNextPage();
    else if (entries.isError) void entries.refetch();
    if (directory.isError) void directory.refetch();
  };

  return (
    <>
      <p role="status" className="sr-only">
        {waitingForServer
          ? "Searching"
          : nothing
            ? "No matches"
            : `Friends and tabs: ${tabs.length}. Expenses and payments: ${total}.`}
      </p>

      <FoldedSection
        key={`tabs:${text}`}
        title="Friends and tabs"
        rows={[
          ...waiting.map((r) => (
            <Row
              key={`request:${r.id}`}
              to="/activity?requests=1"
              icon={<Face person={{ id: r.userId }} size={46} />}
              title={r.name}
              subtitle={r.kind === "tab" ? `Invited you to ${r.tabName}` : "Wants to be friends"}
              chevron
            />
          )),
          ...tabs.map(renderTab),
        ]}
      />

      {shortcuts.length > 0 && (
        <Section title="Settings and shortcuts">
          <Shortcuts items={shortcuts} />
        </Section>
      )}

      <div className={outdated ? "opacity-50 transition-opacity" : "transition-opacity"}>
        <FoldedSection
          key={`people:${query}`}
          title="People in your tabs"
          rows={people.map(({ person, tabs: names }) => (
            <Row
              key={person.participantId}
              to={
                person.userId
                  ? `/tabs/${person.tabId}/members`
                  : `/tabs/${person.tabId}/people/${person.participantId}`
              }
              icon={
                <Face
                  size={46}
                  person={{
                    id: person.userId ?? person.participantId,
                    name: person.name,
                    placeholder: !person.userId,
                  }}
                />
              }
              title={person.name}
              subtitle={`In ${names.join(", ")}`}
            />
          ))}
        />

        <FoldedSection
          key={`repeating:${query}`}
          title="Repeating expenses"
          rows={repeating.map((r) => (
            <Row
              key={r.id}
              to={`/expense/recurring/${r.id}`}
              icon={<IconBubble icon={Repeat2} />}
              title={r.description}
              subtitle={[
                scheduleLabel(r.schedule as RecurringSchedule),
                r.tabName,
                r.status !== "active" && "paused",
              ]
                .filter(Boolean)
                .join(", ")}
              right={<span className="font-semibold">{formatAmount(r.amount, r.currency)}</span>}
            />
          ))}
        />

        {items.length > 0 && (
          <Section title="Expenses and payments" count={total}>
            {items.map(([key, item]) => (
              <ActivityRow key={key} item={item} userId={home.userId} showDate />
            ))}
          </Section>
        )}
      </div>

      {!online ? (
        <p className="px-5 pt-5 text-center text-sm text-muted-foreground">
          You’re offline. Expenses and payments can’t be searched until you’re back.
        </p>
      ) : failed ? (
        <div className="px-4 pt-4">
          <QueryErrorInline
            message={items.length > 0 ? "Couldn’t load everything" : "Couldn’t search your expenses"}
            onRetry={retry}
            retrying={entries.isFetching || directory.isFetching}
          />
        </div>
      ) : waitingForServer && items.length === 0 ? (
        <RowsSkeleton count={3} className="mt-4" />
      ) : nothing && !waitingForServer ? (
        <EmptyState icon={SearchX} title="No matches">
          Try fewer words, a name or an amount.
        </EmptyState>
      ) : null}
      {entries.isFetchingNextPage && <RowsSkeleton count={2} />}
      {entries.hasNextPage && !outdated && <div ref={sentinelRef} className="h-1" />}
    </>
  );
}

type DirectoryPerson = {
  participantId: string;
  userId: string | null;
  name: string;
  tabId: string;
  tabName: string;
};

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section>
      <SectionTitle
        className="px-5"
        right={
          count !== undefined && (
            <span className="font-normal text-muted-foreground">{count}</span>
          )
        }
      >
        {title}
      </SectionTitle>
      {children}
    </section>
  );
}

function FoldedSection({ title, rows }: { title: string; rows: ReactNode[] }) {
  const [open, setOpen] = useState(false);
  if (rows.length === 0) return null;
  const folded = !open && rows.length > SECTION_SIZE + 1;
  return (
    <Section title={title}>
      {folded ? rows.slice(0, SECTION_SIZE) : rows}
      {folded && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-[46px] w-full px-5 text-left font-semibold text-link focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
        >
          Show all {rows.length}
        </button>
      )}
    </Section>
  );
}

function renderTab(item: HomeItem) {
  const others = item.people.length;
  return (
    <Row
      key={item.id}
      to={`/tabs/${item.id}`}
      icon={<FaceGroup people={item.people} name={item.name} />}
      title={item.name}
      subtitle={
        item.username !== undefined
          ? item.username
            ? `@${item.username}`
            : "Friend"
          : others === 0
            ? "Only you so far"
            : `You and ${others} ${others === 1 ? "other" : "others"}`
      }
      right={<SignedAmount amount={item.balance} currency={item.currency} />}
    />
  );
}

function Shortcuts({ items }: { items: Shortcut[] }) {
  const { exporting, exportData } = useExportData();
  return items.map((s) => {
    const row = { title: s.title, subtitle: s.subtitle };
    if ("action" in s) {
      return (
        <Row
          key={s.title}
          {...row}
          icon={exporting ? <Spinner size="sm" className="mx-2" /> : <IconBubble icon={s.icon} />}
          disabled={exporting}
          onClick={() => void exportData()}
        />
      );
    }
    return (
      <Row
        key={s.title}
        {...row}
        icon={<IconBubble icon={s.icon} />}
        chevron
        {...("href" in s
          ? { onClick: () => void window.open(s.href, "_blank", "noopener,noreferrer") }
          : { to: s.to })}
      />
    );
  });
}
