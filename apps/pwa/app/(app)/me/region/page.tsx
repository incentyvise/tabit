import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import { toast } from "sonner";
import { CurrencyPicker } from "@/components/currency-picker";
import { RowsSkeleton } from "@/components/page-skeletons";
import { RowCard, SettingRow } from "@/components/rows";
import { BackButton, Screen, ScreenHeader, SectionTitle } from "@/components/screen";
import { useSheet } from "@/components/sheet";
import { TimeZoneList } from "@/components/time-zones";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { preferencesQuery } from "@/lib/queries";
import { useDefaultCurrency } from "@/lib/use-default-currency";

export function RegionPage() {
  const { refetch } = authClient.useSession();
  const savedCurrency = useDefaultCurrency();
  const { data: preferences } = useQuery(preferencesQuery());
  const currencySheet = useSheet("currency");
  /** What was picked, shown while it's being saved. */
  const [currency, setCurrency] = useState<string | null>(null);
  const [zone, setZone] = useState<string | null>(null);

  const suggestedZone = useMemo(
    () =>
      preferences?.suggestedTimezoneFromRequest?.trim() ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      null,
    [preferences],
  );
  const savedZone = preferences?.timezone?.trim() || "UTC";

  async function saveCurrency(code: string) {
    if (code === savedCurrency) return;
    setCurrency(code);
    const result = await api.profile.update({ defaultCurrency: code });
    if (result.success) {
      await refetch();
      toast.success(`New tabs start in ${code}`);
    } else {
      toast.error(result.error ?? "Couldn’t save your currency");
    }
    setCurrency(null);
  }

  async function saveZone(next: string) {
    if (next === savedZone) return;
    setZone(next);
    const result = await api.preferences.update({ timezone: next === "UTC" ? null : next });
    if (result.success) toast.success("Time zone saved");
    else toast.error(result.error ?? "Couldn’t save your time zone");
    setZone(null);
  }

  return (
    <Screen
      className="px-4 pb-6"
      header={<ScreenHeader left={<BackButton href="/me" />} title="Currency and time zone" />}
    >
      <SectionTitle>For new tabs</SectionTitle>
      <RowCard>
        <SettingRow
          icon={Banknote}
          label="Currency"
          value={currency ?? savedCurrency}
          disabled={currency !== null}
          onClick={currencySheet.show}
        />
      </RowCard>
      <p className="px-1 pt-2.5 text-sm text-muted-foreground">
        Tabs you already have keep their own currency.
      </p>
      <SectionTitle>Time zone</SectionTitle>
      <p className="px-1 pb-2.5 text-sm text-muted-foreground">
        Decides which day a repeating expense is added.
      </p>
      {preferences ? (
        <TimeZoneList
          value={zone ?? savedZone}
          suggested={suggestedZone}
          disabled={zone !== null}
          onChange={(next) => void saveZone(next)}
        />
      ) : (
        <RowsSkeleton className="-mx-4" />
      )}
      <CurrencyPicker
        sheet={currencySheet}
        value={currency ?? savedCurrency}
        onChange={(code) => void saveCurrency(code)}
        subtitle="For new tabs"
      />
    </Screen>
  );
}
