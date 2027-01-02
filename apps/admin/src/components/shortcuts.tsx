import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { NAV } from "@/components/nav";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const PAGES = NAV.flatMap((g) => g.items);

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function useShortcuts({ onSearch, onHelp }: { onSearch: () => void; onHelp: () => void }) {
  const navigate = useNavigate();
  const goUntil = useRef(0);
  const handlers = useRef({ onSearch, onHelp });
  handlers.current = { onSearch, onHelp };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        handlers.current.onSearch();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"],[role="listbox"]')) return;
      if (Date.now() < goUntil.current) {
        goUntil.current = 0;
        const page = PAGES.find((p) => p.key === e.key.toLowerCase());
        if (page) {
          e.preventDefault();
          void navigate({ to: page.to });
        }
        return;
      }
      if (e.key === "g") goUntil.current = Date.now() + 1500;
      else if (e.key === "?") handlers.current.onHelp();
      else if (e.key === "/") {
        e.preventDefault();
        const box = document.querySelector<HTMLInputElement>("[data-page-search]");
        if (box) {
          box.focus();
          box.select();
        } else handlers.current.onSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-foreground/10 px-1.5 font-sans text-[11px] font-medium text-soft">
      {children}
    </kbd>
  );
}

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const rows: Array<[string, string[]]> = [
    ["Search everything", ["⌘", "K"]],
    ["Search this page", ["/"]],
    ["Show this list", ["?"]],
    ...PAGES.map((p): [string, string[]] => [p.label, ["G", p.key.toUpperCase()]]),
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Press G, then the letter, to open a page.</DialogDescription>
        </DialogHeader>
        <dl className="grid max-h-[60vh] gap-x-8 gap-y-2 overflow-y-auto text-sm sm:grid-cols-2">
          {rows.map(([label, keys]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt>{label}</dt>
              <dd className="flex gap-1">
                {keys.map((k, i) => (
                  <Kbd key={i}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
