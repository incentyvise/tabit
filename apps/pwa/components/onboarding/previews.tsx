import { ReceiptText } from "lucide-react";
import type { CurrencyCode } from "shared";
import { formatAmount } from "@/lib/format-amount";
import { UserAvatar } from "@/components/user-avatar";
import { appConfig } from "@/src/config";

/** Rough scale so sample amounts look ordinary in each currency. */
const SCALE: Partial<Record<string, number>> = {
  INR: 50,
  JPY: 100,
  KRW: 1000,
  IDR: 10000,
  THB: 25,
  PHP: 40,
  MXN: 15,
  ZAR: 15,
  CNY: 5,
  HKD: 5,
  NOK: 10,
  SEK: 10,
  DKK: 5,
  BRL: 5,
  PLN: 4,
  AED: 4,
};

function sample(amount: number, currency: string): string {
  // Whole amounts, so drop the decimals: they only take room.
  return formatAmount(amount * (SCALE[currency] ?? 1), currency).replace(
    /[.,]00$/,
    "",
  );
}

export function Avatars({ ids }: { ids: string[] }) {
  return (
    <div className="flex -space-x-2">
      {ids.map((id) => (
        <UserAvatar
          key={id}
          userId={id}
          className="ring-2 ring-background md:ring-card"
        />
      ))}
    </div>
  );
}

/** A sample tab: what the app does, at a glance. */
export function SampleTab({ currency }: { currency: CurrencyCode }) {
  const rows = [
    { id: "sample-priya", text: "Priya paid for Dinner", amount: 48 },
    { id: "sample-you", text: "You paid for Cab", amount: 24 },
    { id: "sample-sam", text: "Sam paid for Villa", amount: 180 },
  ];
  return (
    <div className="w-full rounded-xl border border-border bg-card p-4 shadow-sm md:bg-background">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-medium">
          <ReceiptText className="size-5 text-tab-icon" />
          Goa Trip
        </div>
        <Avatars ids={rows.map((r) => r.id)} />
      </div>
      <ul className="mt-3 divide-y divide-border text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-2.5">
            <UserAvatar userId={r.id} size="sm" />
            <span className="min-w-0 flex-1 truncate">{r.text}</span>
            <span className="tabular-nums text-muted-foreground">
              {sample(r.amount, currency)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-negative">
        You owe Sam {sample(60, currency)}
      </p>
    </div>
  );
}

/** How friends will see the person signing up. */
export function ProfilePreview({
  userId,
  name,
  username,
}: {
  userId: string;
  name: string;
  username: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm md:bg-background">
      <UserAvatar userId={userId} size="xl" />
      <div className="min-w-0">
        <p className="truncate font-medium">{name.trim() || "Your name"}</p>
        <p className="truncate text-sm text-muted-foreground">
          @{username.trim().toLowerCase() || "username"}
        </p>
      </div>
    </div>
  );
}

/** The tab being set up, filling in as people are added. */
export function TabPreview({
  name,
  people,
}: {
  name: string;
  people: { id: string; label: string; note?: string }[];
}) {
  return (
    <div className="rounded-xl border border-border bg-background p-4 shadow-sm">
      <div className="flex items-center gap-2 font-medium">
        <ReceiptText className="size-5 shrink-0 text-tab-icon" />
        <span className="truncate">{name.trim() || "Your tab"}</span>
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <UserAvatar userId={p.id} size="sm" />
            <span className="min-w-0 flex-1 truncate">{p.label}</span>
            {p.note && (
              <span className="text-xs text-muted-foreground">{p.note}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NotificationPreview({ currency }: { currency: string }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm md:bg-background">
      <img src={appConfig.icons.sm.src} alt="" className="size-10 rounded-lg" />
      <div className="min-w-0 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-medium">Priya added Dinner</p>
          <span className="text-xs text-muted-foreground">now</span>
        </div>
        <p className="text-muted-foreground">
          {sample(48, currency)} in Goa Trip. You owe {sample(16, currency)}
        </p>
      </div>
    </div>
  );
}
