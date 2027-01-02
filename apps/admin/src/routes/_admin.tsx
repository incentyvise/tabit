import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Github, Keyboard, LogOut, Menu, Moon, Search, Sun, X } from "lucide-react";
import { authCall, authClient } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import { adminBase, pwaUrl, sourceUrl } from "@/lib/config";
import { useToggleTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { CommandMenu } from "@/components/command-menu";
import { ErrorState, Pill } from "@/components/common";
import { Logo } from "@/components/logo";
import { FullScreen, MessageCard } from "@/components/messages";
import { NAV } from "@/components/nav";
import { Kbd, ShortcutsDialog, useShortcuts } from "@/components/shortcuts";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin")({
  component: AdminLayout,
});

function AdminLayout() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const impersonating = !!session?.session.impersonatedBy;
  const me = useQuery({
    ...orpc.me.queryOptions(),
    enabled: !!session?.user && !impersonating,
  });

  useEffect(() => {
    if (!isPending && !session?.user) void navigate({ to: "/login", replace: true });
  }, [isPending, session, navigate]);

  if (session?.user && impersonating) {
    return <ImpersonationScreen name={session.user.name || session.user.email} />;
  }
  if (me.isError) {
    const status = (me.error as { status?: number }).status;
    if (status === 401 || status === 403) {
      return <NotAuthorized email={session?.user.email ?? ""} message={me.error.message} />;
    }
    return (
      <FullScreen>
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </FullScreen>
    );
  }
  if (!session?.user || !me.data) {
    return (
      <FullScreen>
        <Spinner />
      </FullScreen>
    );
  }
  return <Shell email={me.data.email} />;
}

function Shell({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [help, setHelp] = useState(false);
  useShortcuts({ onSearch: () => setSearching(true), onHelp: () => setHelp(true) });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="flex h-dvh overflow-hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-card transition-[transform,visibility] md:visible md:static md:translate-x-0",
          open ? "visible translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-5">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Tab Admin, overview">
            <Logo className="h-[18px]" />
            <span className="font-display text-lg font-semibold leading-none text-muted-foreground">Admin</span>
            {import.meta.env.DEV && <Pill tone="warning">Local</Pill>}
          </Link>
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Close menu" onClick={() => setOpen(false)}>
            <X />
          </Button>
        </div>
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setSearching(true);
            }}
            className="flex h-10 w-full items-center gap-2 rounded-xl border border-field-border bg-field px-3 text-sm text-muted-foreground hover:text-foreground"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Search</span>
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </button>
        </div>
        <nav aria-label="Pages" className="flex-1 overflow-y-auto px-3 pb-4">
          {NAV.map((group, i) => (
            <div key={group.title ?? i}>
              {group.title && <div className="px-3 pb-1 pt-4 text-xs text-muted-foreground">{group.title}</div>}
              {group.items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  activeOptions={{ exact: item.to === "/", includeSearch: false }}
                  className="flex h-9 items-center gap-2.5 rounded-xl px-3 text-sm text-soft transition-colors hover:bg-foreground/5 hover:text-foreground"
                  activeProps={{ className: "bg-quiet !text-quiet-foreground font-medium" }}
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <SidebarFooter email={email} onHelp={() => setHelp(true)} />
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 px-3 md:hidden">
          <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu />
          </Button>
          <Logo className="h-4" />
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            aria-label="Search"
            onClick={() => setSearching(true)}
          >
            <Search />
          </Button>
        </header>
        <main
          id="main"
          tabIndex={-1}
          data-scroll-restoration-id="admin-main"
          className="min-h-0 flex-1 overflow-y-auto outline-none"
        >
          <div className="mx-auto max-w-7xl px-4 pb-16 pt-2 md:px-8 md:pt-8">
            <Outlet />
          </div>
        </main>
      </div>
      <CommandMenu open={searching} onOpenChange={setSearching} />
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </div>
  );
}

function SidebarFooter({ email, onHelp }: { email: string; onHelp: () => void }) {
  const { dark, toggle } = useToggleTheme();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return (
    <div className="border-t border-border-subtle p-3">
      <div className="truncate px-2 pb-1 text-[13px] text-muted-foreground" title={email}>
        {email}
      </div>
      <div className="flex justify-between">
        <Button asChild variant="ghost" size="icon">
          <a href={pwaUrl} target="_blank" rel="noreferrer" aria-label="Open the app" title="Open the app">
            <ExternalLink />
          </a>
        </Button>
        <Button asChild variant="ghost" size="icon">
          <a href={sourceUrl} target="_blank" rel="noreferrer" aria-label="Source code" title="Source code">
            <Github />
          </a>
        </Button>
        <Button variant="ghost" size="icon" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={onHelp}>
          <Keyboard />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={dark ? "Use the light theme" : "Use the dark theme"}
          title={dark ? "Light theme" : "Dark theme"}
          onClick={toggle}
        >
          {dark ? <Sun /> : <Moon />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Sign out"
          title="Sign out"
          onClick={async () => {
            await authClient.signOut();
            queryClient.clear();
            void navigate({ to: "/login" });
          }}
        >
          <LogOut />
        </Button>
      </div>
    </div>
  );
}

function ImpersonationScreen({ name }: { name: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <FullScreen>
      <MessageCard
        title={`You are in ${name}’s account`}
        actions={
          <>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await authCall(authClient.admin.stopImpersonating(), "Back to your account");
                  window.location.reload();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                  setBusy(false);
                }
              }}
            >
              Back to my account
            </Button>
            <Button asChild variant="quiet">
              <a href={pwaUrl} target="_blank" rel="noreferrer">
                <ExternalLink /> Open the app
              </a>
            </Button>
          </>
        }
      >
        This browser is signed in as them for up to an hour, and what you change in the app counts as theirs. Come back
        here when you’re done.
      </MessageCard>
    </FullScreen>
  );
}

function NotAuthorized({ email, message }: { email: string; message: string }) {
  return (
    <FullScreen>
      <MessageCard
        title="You can’t open the admin"
        actions={
          <Button
            variant="quiet"
            onClick={async () => {
              await authClient.signOut();
              window.location.href = `${adminBase}login`;
            }}
          >
            <LogOut /> Sign out
          </Button>
        }
      >
        You are signed in as {email}. {message}.
      </MessageCard>
    </FullScreen>
  );
}
