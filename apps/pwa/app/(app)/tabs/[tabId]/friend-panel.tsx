import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Settings, Users } from "lucide-react";
import { FaceGroup } from "@/components/face";
import { Row, SignedAmount } from "@/components/rows";
import { BackButton } from "@/components/screen";
import { Sheet, useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { formatAmount } from "@/lib/format-amount";
import { collectDebts, homeTotals, totalsCurrency } from "@/lib/home-balances";
import { Link } from "@/lib/navigation";
import { fxRatesQuery, sharedGroupTabsQuery, tabsQuery } from "@/lib/queries";
import { useDefaultCurrency } from "@/lib/use-default-currency";
import { PokeFace } from "./poke-face";
import { QuickLinks } from "./quick-links";
import { RemindButton } from "./remind-sheet";
import type { TabPerson, TabView } from "./use-tab";

/**
 * Top of a friend's tab: what's owed between you over all your tabs, and what
 * to do about it. Remind and Settle up are about this tab only; poking is for fun.
 */
export function FriendPanel({
  view,
  friend,
  net,
}: {
  view: TabView;
  friend: TabPerson;
  /** Between you two, in this tab. Undefined while loading. */
  net: number | undefined;
}) {
  const { tab, currency, userId } = view;
  const tabId = tab?.id ?? "";
  const together = useTogether(tabId, friend, currency, net);
  const breakdown = useSheet("together");
  const short = friend.name;
  const owed = net !== undefined && net > 0;

  const headline =
    together.total === undefined
      ? short
      : Math.abs(together.total) < 0.005
        ? `You and ${short} are even`
        : together.total > 0
          ? `${short} owes you ${formatAmount(together.total, together.currency)}`
          : `You owe ${short} ${formatAmount(-together.total, together.currency)}`;

  return (
    <>
      <header className="shrink-0 rounded-[32px] bg-primary px-[18px] pb-4 pt-1 text-center">
        <div className="-mx-3 flex min-h-[46px] items-center [&_button]:text-white">
          <BackButton href="/tabs" />
          <span className="flex-1" />
          <Button asChild variant="ghost" size="icon" className="text-white [&_svg]:size-[22px]">
            <Link to={`/tabs/${tabId}/manage`} aria-label="Manage tab">
              <Settings />
            </Link>
          </Button>
        </div>
        <PokeFace friendTabId={tabId} person={friend.person} name={short} />
        <h1 className="mt-2.5 text-balance font-display text-[26px] font-semibold leading-tight">
          {headline}
        </h1>
        <p className="mt-0.5 text-primary-label">
          {[
            friend.username && `@${friend.username}`,
            together.shared.length > 0 &&
              net !== undefined &&
              (Math.abs(net) < 0.005
                ? "even in this tab"
                : net > 0
                  ? `owes you ${formatAmount(net, currency)} in this tab`
                  : `you owe ${formatAmount(-net, currency)} in this tab`),
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        <div className="mt-3 flex gap-2.5 *:flex-1">
          <Button asChild variant="white">
            <Link to={`/tabs/${tabId}/settle/record`}>
              {net !== undefined && Math.abs(net) < 0.005 ? "Record payment" : "Settle up"}
            </Link>
          </Button>
          {owed && (
            <RemindButton
              variant="panel"
              friendTabId={tabId}
              friendName={short}
              amountDisplay={formatAmount(net, currency)}
            />
          )}
        </div>
      </header>
      <QuickLinks tabId={tabId}>
        {together.shared.length > 0 && (
          <button type="button" onClick={breakdown.show}>
            <Users /> {together.shared.length + 1} tabs
          </button>
        )}
      </QuickLinks>

      <Sheet sheet={breakdown} title={`You and ${short}`}>
        <p className="mb-1 text-sm text-muted-foreground">
          What’s owed between you two in each tab you share.
        </p>
        <Row
          className="px-1"
          icon={<FaceGroup people={[friend.person]} />}
          title="Just you two"
          subtitle="This tab"
          onClick={breakdown.close}
          right={<SignedAmount amount={net ?? 0} currency={currency} settledLabel="Even" />}
        />
        {together.shared.map((t) => (
          <Row
            key={t.id}
            className="px-1"
            to={`/tabs/${t.id}`}
            icon={
              <FaceGroup
                people={t.memberUserIds.filter((id) => id !== userId).map((id) => ({ id }))}
              />
            }
            title={t.name}
            right={
              <>
                <SignedAmount amount={t.between} currency={t.currency} settledLabel="Even" />
                <ChevronRight size={18} className="text-muted-foreground" />
              </>
            }
          />
        ))}
      </Sheet>
    </>
  );
}

/** The same sums as the Tabs page, for one person. */
function useTogether(
  tabId: string,
  friend: TabPerson,
  tabCurrency: string,
  net: number | undefined,
) {
  const defaultCurrency = useDefaultCurrency();
  const { data: tabs } = useQuery(tabsQuery());
  const { data: sharedTabs } = useQuery(sharedGroupTabsQuery(tabId));

  const debts = useMemo(
    () =>
      collectDebts(tabs ?? [], [
        {
          id: tabId,
          currency: tabCurrency,
          balance: net ?? 0,
          friend: { id: friend.userId ?? "", name: friend.name, username: friend.username },
        },
      ]).filter((d) => d.personId === friend.userId),
    [tabs, tabId, tabCurrency, net, friend],
  );
  const { currency, needRates } = totalsCurrency(debts, defaultCurrency);
  const rates = useQuery(fxRatesQuery(currency, needRates));
  const totals = homeTotals(debts, currency, rates.data ?? {});
  const converted = totals.unconverted.length === 0;
  const total = (totals.owed[0]?.amount ?? 0) - (totals.owe[0]?.amount ?? 0);
  const ready = net !== undefined && !!tabs;

  return {
    // Without a rate the total would be wrong; this tab alone never is.
    total: !ready ? net : converted ? total : net,
    currency: ready && converted ? currency : tabCurrency,
    shared: (sharedTabs ?? []).map((t) => ({
      ...t,
      between: debts.find((d) => d.tabId === t.id)?.amount ?? 0,
    })),
  };
}
