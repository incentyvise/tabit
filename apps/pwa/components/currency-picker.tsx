import { useMemo, useState, type ReactNode } from "react";
import { CURATED_CURRENCIES, getCurrency } from "shared";
import { OptionRow } from "@/components/choice";
import { PageSheet, type SheetControl } from "@/components/sheet";
import { Input } from "@/components/ui/input";
import { ScreenFooter } from "@/components/screen";
import { Button } from "@/components/ui/button";

/** Search and pick a currency. Covers the page, because it has a text field. */
export function CurrencyPicker({
  sheet,
  value,
  onChange,
  title = "Currency",
  subtitle,
  suggested = [],
  notes = {},
  children,
  confirm = false,
}: {
  sheet: SheetControl;
  value: string;
  onChange: (code: string) => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Shown first. */
  suggested?: string[];
  /** Extra text per currency, e.g. "this tab’s currency". */
  notes?: Record<string, string>;
  /** Above the search field. */
  children?: ReactNode;
  /** Keep the list open after a pick, with a button to finish. */
  confirm?: boolean;
}) {
  const [query, setQuery] = useState("");
  const codes = useMemo(() => {
    const all = [...new Set([value, ...suggested, ...CURATED_CURRENCIES])];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((code) => {
      const c = getCurrency(code);
      return (
        code.toLowerCase().includes(q) ||
        c?.name.toLowerCase().includes(q) ||
        c?.symbol.toLowerCase() === q
      );
    });
    // The picked one moves to the top next time, not under the finger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sheet.open]);

  return (
    <PageSheet
      sheet={sheet}
      title={title}
      subtitle={subtitle}
      footer={
        confirm && (
          <ScreenFooter>
            <Button size="lg" onClick={sheet.close}>
              Use {value}
            </Button>
          </ScreenFooter>
        )
      }
    >
      {children}
      <Input
        type="search"
        aria-label="Search currencies"
        placeholder="Search currencies"
        autoCorrect="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="mt-2">
        {codes.map((code) => {
          const c = getCurrency(code);
          return (
            <OptionRow
              key={code}
              title={`${code} ${c && c.symbol !== code ? c.symbol : ""}`}
              subtitle={[c?.name ?? code, notes[code]].filter(Boolean).join(", ")}
              selected={code === value}
              onSelect={() => {
                onChange(code);
                if (!confirm) sheet.close();
              }}
            />
          );
        })}
        {codes.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">No currency found.</p>
        )}
      </div>
    </PageSheet>
  );
}
