import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDownUp, ChevronDown, UserPlus } from "lucide-react";
import { OptionRow } from "@/components/choice";
import { Face, FaceGroup } from "@/components/face";
import { GettingStarted } from "@/components/onboarding/getting-started";
import { QueryErrorCard } from "@/components/query-error";
import { Row, SignedAmount } from "@/components/rows";
import { IconButton, Screen, SectionTitle } from "@/components/screen";
import { Sheet, useSheet } from "@/components/sheet";
import { RowsSkeleton } from "@/components/page-skeletons";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { formatEntryDate } from "@/lib/format-date";
import {
  sectionHomeItems,
  sortHomeItems,
  type HomeItem,
  type HomeSort,
  type HomeTotals,
} from "@/lib/home-balances";
import { Link, useNavigate, useSearchParams } from "@/lib/navigation";
import { splitSettledTabs } from "@/lib/tab-sections";
import { cn } from "@/lib/utils";
import { BalancePanels } from "./balance-panels";
import { EveryoneSheet, type Side } from "./everyone-sheet";
import { RequestsBanner, RequestsSheet, usePendingRequests } from "./requests";
import { useHome } from "./use-home";

const SORT_KEY = "tabit:homeSort";
const SORTS: Array<{ value: HomeSort; title: string; subtitle: string }> = [
  { value: "owing", title: "Who owes whom", subtitle: "Owed to you first, then what you owe" },
  { value: "recent", title: "Most recent", subtitle: "Latest expense first" },
  { value: "expenses", title: "Most expenses", subtitle: "Busiest first" },
  { value: "name", title: "A to Z", subtitle: "By name" },
];

function savedSort(): HomeSort {
  try {
    const saved = localStorage.getItem(SORT_KEY);
    return SORTS.find((s) => s.value === saved)?.value ?? "owing";
  } catch {
    return "owing";
  }
}

export function HomePage() {
  const home = useHome();
  const { requests, loaded: requestsLoaded } = usePendingRequests();
  const [sort, setSort] = useState(savedSort);
  const [side, setSide] = useState<Side>("owed");
  const sortSheet = useSheet("sort");
  const everyone = useSheet("everyone");
  const requestsSheet = useSheet("requests");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // From a friend-request notification: open the requests, once.
  const wantsRequests = searchParams.has("requests");
  const showRequests = requestsSheet.show;
  useEffect(() => {
    if (!wantsRequests || !requestsLoaded) return;
    void Promise.resolve(navigate("/tabs", { replace: true })).then(() => {
      if (requests.length > 0) showRequests();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsRequests, requestsLoaded]);

  function pickSort(next: HomeSort) {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // remembered until the page closes
    }
    sortSheet.close();
  }

  const { active, settled } = useMemo(
    () => splitSettledTabs(sortHomeItems(home.items, sort)),
    [home.items, sort],
  );
  const empty = !home.loading && !home.failed && home.items.length === 0;

  const header = (
    <header className="-mr-2 flex min-h-[54px] items-center">
      <Wordmark className="h-6 w-auto text-white [&_path:last-child]:fill-white" />
      <span className="flex-1" />
      {home.items.length > 0 && (
        <IconButton label="Sort" onClick={sortSheet.show}>
          <ArrowDownUp />
        </IconButton>
      )}
      <Button asChild variant="ghost" size="icon" className="text-white [&_svg]:size-[22px]">
        <Link to="/tabs/new" aria-label="New tab or friend">
          <UserPlus />
        </Link>
      </Button>
    </header>
  );

  const banner = <RequestsBanner requests={requests} onOpen={requestsSheet.show} />;

  return (
    <>
      {home.failed ? (
        <Screen header={<Panel>{header}</Panel>}>
          <QueryErrorCard title="We couldn’t load your tabs" onRetry={home.retry} />
        </Screen>
      ) : home.loading ? (
        <Screen
          header={
            <Panel>
              {header}
              <div aria-hidden className="h-[100px] animate-pulse py-6">
                <div className="h-4 w-24 rounded-full bg-white/20" />
                <div className="mt-3 h-7 w-32 rounded-full bg-white/20" />
              </div>
            </Panel>
          }
        >
          <RowsSkeleton className="mt-6" />
        </Screen>
      ) : empty ? (
        <FirstDay header={header} banner={banner} userId={home.userId} name={home.firstName} />
      ) : (
        <Screen
          header={
            <BalancePanels
              header={header}
              totals={home.totals}
              onShowEveryone={(s) => {
                setSide(s);
                everyone.show();
              }}
            />
          }
          className="flex flex-col pb-6"
        >
          {banner}
          <GettingStarted userId={home.userId} className="mx-4 mt-3" />
          <EvenedOut items={active} totals={home.totals} />
          <HomeList items={active} sort={sort} />
          {settled.length > 0 && <Settled items={settled} />}
        </Screen>
      )}

      <Sheet sheet={sortSheet} title="Sort your list">
        {SORTS.map((s) => (
          <OptionRow
            key={s.value}
            title={s.title}
            subtitle={s.subtitle}
            selected={s.value === sort}
            onSelect={() => pickSort(s.value)}
          />
        ))}
      </Sheet>
      <EveryoneSheet sheet={everyone} side={side} onSideChange={setSide} totals={home.totals} />
      <RequestsSheet sheet={requestsSheet} requests={requests} />
    </>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="shrink-0 rounded-[32px] bg-primary px-[18px] pb-4 pt-1">{children}</div>;
}

/** The top counts people, the list counts tabs: says so when only one shows a debt. */
function EvenedOut({ items, totals }: { items: HomeItem[]; totals: HomeTotals }) {
  const { owed, owe } = sectionHomeItems(items);
  const text =
    owe.length > 0 && totals.oweTotal === 0 && totals.owedTotal > 0
      ? "With all your tabs added up, you don’t owe anyone."
      : owed.length > 0 && totals.owedTotal === 0 && totals.oweTotal > 0
        ? "With all your tabs added up, nobody owes you."
        : null;
  if (!text || totals.unconverted.length > 0) return null;
  return <p className="px-5 pt-3 text-sm text-muted-foreground">{text}</p>;
}

function HomeList({ items, sort }: { items: HomeItem[]; sort: HomeSort }) {
  if (items.length === 0) {
    return (
      <p className="px-5 py-8 text-center text-muted-foreground">
        Everything’s settled. Older tabs are under Settled below.
      </p>
    );
  }
  if (sort !== "owing") return <div className="mt-3">{items.map(renderItem)}</div>;
  const { owed, owe, even } = sectionHomeItems(items);
  return (
    <>
      <Section title="Tabs where you’re owed" items={owed} />
      <Section title="Tabs where you owe" items={owe} />
      <Section title="Nothing owed" items={even} />
    </>
  );
}

function Section({ title, items }: { title: string; items: HomeItem[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <SectionTitle className="px-5">{title}</SectionTitle>
      {items.map(renderItem)}
    </section>
  );
}

function renderItem(item: HomeItem) {
  return (
    <Row
      key={item.id}
      to={`/tabs/${item.id}`}
      icon={<FaceGroup people={item.people} name={item.name} />}
      title={item.name}
      subtitle={itemSummary(item)}
      right={<SignedAmount amount={item.balance} currency={item.currency} />}
    />
  );
}

function itemSummary({ expenseCount, lastExpenseDate }: HomeItem): string {
  if (expenseCount === 0) return "No expenses yet";
  const count = `${expenseCount} ${expenseCount === 1 ? "expense" : "expenses"}`;
  if (!lastExpenseDate) return count;
  const day = formatEntryDate(lastExpenseDate);
  return `${count}, active ${/\d{4}$/.test(day) ? `on ${day}` : day.toLowerCase()}`;
}

/** Folded away: all square, and nothing happened for a week. */
function Settled({ items }: { items: HomeItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-[52px] w-full items-center justify-between px-5 text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
      >
        Settled, {items.length}
        <ChevronDown size={18} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && items.map(renderItem)}
    </section>
  );
}

function FirstDay({
  header,
  banner,
  userId,
  name,
}: {
  header: ReactNode;
  banner: ReactNode;
  userId: string;
  name: string;
}) {
  return (
    <Screen
      className="pb-6"
      header={
        <Panel>
          {header}
          <h1 className="text-balance font-display text-[28px] font-semibold leading-tight">
            {name ? `Hi ${name}, let’s` : "Let’s"} start your first tab
          </h1>
          <div className="flex justify-center gap-3 pb-1.5 pt-5" aria-hidden>
            {[userId, "maya", "jonas", "priya"].map((id) => (
              <Face key={id} person={{ id }} size={64} className="ring-4 ring-white/18" />
            ))}
          </div>
        </Panel>
      }
    >
      {banner}
      <div className="px-4 pt-3">
        <GettingStarted userId={userId} />
        <p className="px-1 pb-1 pt-4 text-soft">
          Start a tab for a trip, your flat or any group. For just one other
          person, add them as a friend.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <Button asChild>
            <Link to="/tabs/new">Create a tab</Link>
          </Button>
          <Button asChild variant="quiet">
            <Link to="/friends/addFriend">Add a friend</Link>
          </Button>
        </div>
      </div>
    </Screen>
  );
}
