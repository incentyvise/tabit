import { useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import { useHome } from "@/app/(app)/home/use-home";
import { FaceGroup } from "@/components/face";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Row, SignedAmount } from "@/components/rows";
import { PageSheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sortHomeItems } from "@/lib/home-balances";

type TabPickerProps = {
  value: string | null;
  onPick: (tabId: string) => void;
  onNew: () => void;
};

/** Friends and groups in one list, the ones used last on top. Archived ones only show up in a search. */
export function TabPickerList({ value, onPick, onNew }: TabPickerProps) {
  const { items, loading, failed, retry } = useHome();
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    const sorted = sortHomeItems(items, "recent");
    return q
      ? sorted.filter(
          (i) => i.name.toLowerCase().includes(q) || i.username?.toLowerCase().includes(q),
        )
      : sorted.filter((i) => !i.archived || i.id === value);
  }, [items, query, value]);

  if (failed) return <QueryErrorCard title="We couldn’t load your tabs" onRetry={retry} />;
  if (loading && items.length === 0) return <RowsSkeleton className="-mx-4" />;
  return (
    <>
      <Input
        type="search"
        aria-label="Search friends and tabs"
        placeholder="Search friends and tabs"
        autoCorrect="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="mt-2">
        {shown.map((item) => (
          <Row
            key={item.id}
            className="px-1"
            icon={<FaceGroup people={item.people} name={item.name} />}
            title={item.name}
            subtitle={
              item.username !== undefined
                ? "Just you two"
                : item.people.length === 0
                  ? "Group"
                  : `${item.people.length + 1} people`
            }
            aria-pressed={item.id === value}
            right={
              <>
                {item.expenseCount > 0 && (
                  <SignedAmount amount={item.balance} currency={item.currency} />
                )}
                {item.id === value && <Check size={20} className="shrink-0 text-link" />}
              </>
            }
            onClick={() => onPick(item.id)}
          />
        ))}
        {shown.length === 0 && (
          <p className="py-6 text-center text-muted-foreground">Nobody and no tab by that name.</p>
        )}
      </div>
      <Button variant="quiet" className="mt-3 w-full" onClick={onNew}>
        <Plus /> New tab or friend
      </Button>
    </>
  );
}

export function TabPickerSheet({ sheet, ...props }: TabPickerProps & { sheet: SheetControl }) {
  return (
    <PageSheet sheet={sheet} title="Where does it go?">
      <TabPickerList
        {...props}
        onPick={(id) => {
          props.onPick(id);
          sheet.close();
        }}
      />
    </PageSheet>
  );
}
