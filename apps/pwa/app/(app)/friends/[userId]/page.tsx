import { Hand, UserX } from "lucide-react";
import { usePokePerson } from "@/app/(app)/tabs/[tabId]/settle-sheet";
import { EmptyState } from "@/components/empty-state";
import { Face, FaceGroup } from "@/components/face";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Row, SignedAmount } from "@/components/rows";
import { BackButton, Screen, ScreenHeader, SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { betweenHeadline, itemSummary } from "@/lib/home-balances";
import { Link, useParams } from "@/lib/navigation";
import { useFriend } from "./use-friend";

/** Someone you share tabs with: what's owed between you, tab by tab. */
export function FriendPage() {
  const { userId = "" } = useParams<{ userId: string }>();
  const friend = useFriend(userId);
  const { name, shared } = friend;

  if (friend.notFound || friend.failed) {
    return (
      <Screen header={<ScreenHeader left={<BackButton href="/tabs" />} />}>
        {friend.notFound ? (
          <EmptyState
            icon={UserX}
            title="We can’t find this person"
            action={
              <Button asChild size="lg">
                <Link to="/tabs">Go to Tabs</Link>
              </Button>
            }
          >
            You don’t share a tab with them any more.
          </EmptyState>
        ) : (
          <QueryErrorCard title="We couldn’t load this person" onRetry={friend.retry} />
        )}
      </Screen>
    );
  }

  return (
    <Screen
      className="pb-6"
      header={
        <header className="shrink-0 rounded-[32px] bg-primary px-[18px] pb-4 pt-1 text-center">
          <div className="-mx-3 flex min-h-[46px] items-center [&_button]:text-white">
            <BackButton href="/tabs" />
          </div>
          <Face
            person={{ id: userId }}
            size={84}
            className="mx-auto -mt-7 ring-4 ring-white/18"
          />
          <h1 className="mt-2.5 text-balance font-display text-[26px] font-semibold leading-tight">
            {name ? (
              betweenHeadline(name, friend.total, friend.currency)
            ) : (
              <Skeleton className="mx-auto h-8 w-48 rounded-full bg-white/20" />
            )}
          </h1>
          {friend.username && <p className="mt-0.5 text-primary-label">@{friend.username}</p>}
          {name && friend.canPoke && <PokeFriend userId={userId} name={name} />}
        </header>
      }
    >
      {friend.loading ? (
        <RowsSkeleton count={3} className="mt-4" />
      ) : (
        <>
          <SectionTitle className="px-5">
            {shared.length === 1 ? "1 tab together" : `${shared.length} tabs together`}
          </SectionTitle>
          {shared.map((t) => (
            <Row
              key={t.id}
              to={`/tabs/${t.id}`}
              icon={<FaceGroup people={t.people} name={t.name} />}
              title={t.direct ? "Just you two" : t.name}
              subtitle={t.archived ? "Archived" : itemSummary(t)}
              right={
                <SignedAmount amount={t.between} currency={t.currency} settledLabel="Even" />
              }
            />
          ))}
          {friend.approximate && (
            <p className="px-5 pt-3 text-sm text-muted-foreground">
              Total converted to {friend.currency} with today’s rates.
            </p>
          )}
        </>
      )}
    </Screen>
  );
}

function PokeFriend({ userId, name }: { userId: string; name: string }) {
  const { poke, state } = usePokePerson(userId);
  return (
    <Button
      variant="white"
      className="mt-3 w-full"
      disabled={state !== "idle"}
      onClick={() => void poke()}
    >
      <Hand /> {state === "sent" ? "Poked!" : `Poke ${name}`}
    </Button>
  );
}
