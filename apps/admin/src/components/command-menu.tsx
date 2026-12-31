import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bot, Loader2, Receipt, Search, Wallet } from "lucide-react";
import { orpc } from "@/lib/orpc";
import { cn } from "@/lib/utils";
import { NAV } from "@/components/nav";
import { PersonAvatar } from "@/components/person";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type Item = { id: string; group: string; label: string; hint?: string | null; icon: ReactNode; run: () => void };

const GROUPS = { user: "Users", tab: "Tabs", expense: "Expenses", app: "Connected apps" } as const;

/** ⌘K: jump to any page, person, tab, expense or app. Ids work too. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="top-[12vh] max-w-[min(38rem,95vw)] translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Search and go to</DialogTitle>
        {open && <Menu close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Menu({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const listId = useId();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const trimmed = text.trim();

  useEffect(() => {
    const t = setTimeout(() => setQuery(trimmed), 180);
    return () => clearTimeout(t);
  }, [trimmed]);

  const enabled = query.length >= 2;
  const search = useQuery({
    ...orpc.search.queryOptions({ input: { q: query } }),
    enabled,
    placeholderData: keepPreviousData,
  });

  const items = useMemo<Item[]>(() => {
    const go = (to: () => unknown) => () => {
      close();
      void to();
    };
    const words = trimmed.toLowerCase();
    const pages: Item[] = NAV.flatMap((g) => g.items)
      .filter((p) => `${p.label} ${p.also ?? ""}`.toLowerCase().includes(words))
      .map((p) => ({
        id: `page-${p.to}`,
        group: "Pages",
        label: p.label,
        icon: <p.icon className="size-4 text-muted-foreground" />,
        run: go(() => navigate({ to: p.to })),
      }));
    const hits: Item[] = (enabled && trimmed.length >= 2 ? (search.data ?? []) : []).map((h) => ({
      id: `${h.kind}-${h.id}`,
      group: GROUPS[h.kind],
      label: h.title,
      hint: h.subtitle,
      icon:
        h.kind === "user" ? (
          <PersonAvatar id={h.id} pictureId={h.pictureId} className="size-6" />
        ) : h.kind === "tab" ? (
          <Wallet className="size-4 text-muted-foreground" />
        ) : h.kind === "expense" ? (
          <Receipt className="size-4 text-muted-foreground" />
        ) : (
          <Bot className="size-4 text-muted-foreground" />
        ),
      run: go(() =>
        h.kind === "user"
          ? navigate({ to: "/users/$userId", params: { userId: h.id } })
          : h.kind === "tab"
            ? navigate({ to: "/tabs/$tabId", params: { tabId: h.id } })
            : h.kind === "expense"
              ? navigate({ to: "/expenses/$expenseId", params: { expenseId: h.id } })
              : navigate({ to: "/apps/$clientId", params: { clientId: h.id } }),
      ),
    }));
    return [...hits, ...pages];
  }, [trimmed, enabled, search.data, navigate, close]);

  useEffect(() => setIndex(0), [trimmed, search.data]);
  const active = Math.min(index, Math.max(items.length - 1, 0));
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const waiting = trimmed.length >= 2 && (query !== trimmed || search.isFetching);

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border-subtle px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
          aria-label="Search users, tabs, expenses, apps and pages"
          placeholder="Search by name, email, description or id"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (items.length) setIndex((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              // Results for the text as typed are still on their way.
              if (!waiting || items[active]?.group === "Pages") items[active]?.run();
            }
          }}
        />
        {waiting && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>
      <div ref={list} id={listId} role="listbox" aria-label="Results" className="max-h-[55vh] overflow-y-auto p-2">
        {items.map((item, i) => (
          <div key={item.id}>
            {item.group !== items[i - 1]?.group && (
              <div className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground first:pt-1">{item.group}</div>
            )}
            <div
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setIndex(i)}
              onClick={item.run}
              className={cn(
                "flex h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm",
                i === active && "bg-quiet text-quiet-foreground",
              )}
            >
              <span className="flex size-6 shrink-0 items-center justify-center">{item.icon}</span>
              <span className="shrink-0 truncate font-medium">{item.label}</span>
              {item.hint && <span className="min-w-0 truncate text-muted-foreground">{item.hint}</span>}
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div className="px-3 py-10 text-center text-sm text-muted-foreground">
            {search.isError ? `Search failed: ${search.error.message}` : waiting ? "Searching" : "Nothing matches."}
          </div>
        )}
      </div>
    </>
  );
}
