import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Loader2, LogOut, Pencil, ShieldOff, UserRoundCog } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { authCall, authClient } from "@/lib/auth-client";
import { adminBase } from "@/lib/config";
import { adminRpc, orpc, type AdminData } from "@/lib/orpc";
import {
  describeUserAgent, displayName, fmtDate, fmtDateTime, fmtMoney, fmtMs, fmtNumber, plural, tabTitle,
} from "@/lib/format";
import { sentence } from "@/lib/labels";
import { oneOf, validate } from "@/lib/list-search";
import {
  CopyId, Empty, ErrorState, KeyValue, LoadingBlock, PageHeader, Pill, Section, Stat, StatGrid, StatusPill, Time,
} from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { DataTable } from "@/components/data-table";
import { Segmented } from "@/components/filters";
import { auditColumns, expenseColumns, paymentColumns, ruleColumns } from "@/components/ledger";
import { AdminHistory, Notes } from "@/components/notes";
import { PersonAvatar, PersonLink } from "@/components/person";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const VIEWS = ["money", "access", "activity"] as const;

export const Route = createFileRoute("/_admin/users/$userId")({
  validateSearch: validate(z.object({ view: oneOf(VIEWS) })),
  component: UserPage,
});

type UserData = AdminData["users"]["get"];
const FEW = 10;

function UserPage() {
  const { userId } = Route.useParams();
  const { view = "profile" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery(orpc.users.get.queryOptions({ input: { userId } }));
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.users.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.log.key() }),
    ]);

  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingBlock rows={4} />;
  const data = query.data;
  const { user, isAdmin } = data;

  return (
    <>
      <PageHeader
        documentTitle={displayName(user)}
        leading={<PersonAvatar id={user.id} pictureId={user.pictureId} className="size-16" />}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {displayName(user)}
            {isAdmin && <Pill tone="primary">Admin</Pill>}
            {user.banned && <Pill tone="negative">Banned</Pill>}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {user.username && <span>@{user.username}</span>}
            <CopyId value={user.email} label="email" className="font-sans text-sm" />
            <span>
              Last seen <Time value={user.lastSeenAt} className="lowercase" />
            </span>
          </span>
        }
        actions={<Actions data={data} refresh={refresh} />}
      />

      <div className="space-y-4">
        {user.banned && (
          <Section className="border border-danger-strong">
            <p className="text-sm">
              <span className="font-medium text-danger-text">
                Banned {user.banExpires ? `until ${fmtDateTime(user.banExpires)}` : "for good"}.
              </span>{" "}
              {user.banReason || "No reason was given."}
            </p>
          </Section>
        )}
        <Segmented
          label="Section"
          value={view}
          options={[
            { value: "profile", label: "Profile" },
            { value: "money", label: "Money" },
            { value: "access", label: `Devices and apps` },
            { value: "activity", label: "Activity" },
          ]}
          onChange={(v) => void navigate({ search: { view: v === "profile" ? undefined : v }, replace: true })}
        />
        {view === "profile" && <Profile data={data} />}
        {view === "money" && <Money userId={userId} />}
        {view === "access" && <Access data={data} refresh={refresh} />}
        {view === "activity" && <Activity data={data} />}
      </div>
    </>
  );
}

function Actions({ data, refresh }: { data: UserData; refresh: () => Promise<unknown> }) {
  const { user, isAdmin, sessions } = data;
  const name = displayName(user);
  return (
    <>
      <EditProfile user={user} refresh={refresh} />
      {!isAdmin && (
        <ConfirmButton
          variant="quiet"
          title={`Open ${name}’s account?`}
          description="This browser is signed in as them for up to an hour. They aren’t told, and what you change in the app counts as theirs. The admin log keeps who, when and why."
          reason={{ label: "Why", placeholder: "For example: they asked for help with a balance", required: true }}
          confirmLabel="Open account"
          onConfirm={async (reason) => {
            await authCall(
              authClient.admin.impersonateUser(
                { userId: user.id },
                { headers: { "x-admin-reason": encodeURIComponent(reason) } },
              ),
              `You are in ${name}’s account`,
            );
            window.location.href = adminBase;
          }}
        >
          <UserRoundCog /> Open account
        </ConfirmButton>
      )}
      <ConfirmButton
        variant="quiet"
        disabled={sessions.length === 0}
        title={`Sign ${name} out everywhere?`}
        description={`They have to sign in again on ${plural(sessions.length, "device")}.`}
        confirmLabel="Sign out"
        destructive
        onConfirm={async () => {
          await authCall(authClient.admin.revokeUserSessions({ userId: user.id }), "Signed out everywhere");
          await refresh();
        }}
      >
        <LogOut /> Sign out everywhere
      </ConfirmButton>
      {!isAdmin &&
        (user.banned ? (
          <ConfirmButton
            variant="positive"
            title={`Unban ${name}?`}
            description="They can sign in again."
            confirmLabel="Unban"
            onConfirm={async () => {
              await authCall(authClient.admin.unbanUser({ userId: user.id }), "Unbanned");
              await refresh();
            }}
          >
            <ShieldOff /> Unban
          </ConfirmButton>
        ) : (
          <BanDialog userId={user.id} name={name} onDone={refresh} />
        ))}
    </>
  );
}

function Profile({ data }: { data: UserData }) {
  const { user, stats, tabs, preferences, requests } = data;
  return (
    <>
      <StatGrid>
        <Stat label="Friends" value={fmtNumber(stats.friends)} />
        <Stat label="Group tabs" value={fmtNumber(stats.groupTabs)} />
        <Stat label="Expenses added" value={fmtNumber(user.expenseCount)} />
        <Stat label="Payments recorded" value={fmtNumber(stats.settlementsRecorded)} />
        <Stat label="Repeating expenses" value={fmtNumber(stats.recurringRules)} />
        <Stat label="AI calls" value={fmtNumber(stats.aiCalls)} />
      </StatGrid>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Section title={plural(tabs.length, "tab")} className="lg:col-span-2" flush>
          <DataTable
            rows={tabs}
            rowKey={(t) => t.id}
            first={12}
            empty="Not in any tab."
            columns={[
              {
                key: "tab",
                header: "Tab",
                cell: (t) => (
                  <div className="flex items-center gap-2">
                    <Link
                      to="/tabs/$tabId"
                      params={{ tabId: t.id }}
                      className="row-link block max-w-52 truncate font-medium"
                    >
                      {tabTitle(t)}
                    </Link>
                    {t.isDirect && <Pill>Friends</Pill>}
                    {t.archivedAt && <Pill>Archived</Pill>}
                  </div>
                ),
              },
              { key: "expenses", header: "Expenses", align: "right", cell: (t) => fmtNumber(t.expenseCount) },
              {
                key: "balance",
                header: "Balance",
                align: "right",
                cell: (t) =>
                  Math.abs(t.balance) < 0.005 ? (
                    <span className="text-muted-foreground">Settled</span>
                  ) : (
                    <span className={`whitespace-nowrap ${t.balance > 0 ? "text-positive-text" : "text-negative-text"}`}>
                      {t.balance > 0 ? "is owed " : "owes "}
                      {fmtMoney(Math.abs(t.balance), t.currency)}
                    </span>
                  ),
              },
              { key: "activity", header: "Last activity", cell: (t) => <Time value={t.lastActivityAt} /> },
            ]}
          />
        </Section>
        <div className="space-y-4">
          <Section title="Details">
            <KeyValue
              items={[
                ["Email", user.emailVerified ? "Confirmed" : "Not confirmed"],
                ["Currency", user.defaultCurrency ?? "Not set"],
                ["Timezone", user.timezone ?? "Not set"],
                ["Joined", <Time key="j" value={user.createdAt} exact="datetime" />],
                ["Changed", <Time key="u" value={user.updatedAt} exact="datetime" />],
                ["Id", <CopyId key="i" value={user.id} label="user id" />],
              ]}
            />
            {preferences.length > 0 && (
              <div className="mt-5 border-t border-border-subtle pt-4">
                <h3 className="mb-2 text-sm font-medium">Settings they changed</h3>
                <KeyValue items={preferences.map((p) => [sentence(p.key), p.value])} />
              </div>
            )}
          </Section>
          {requests.length > 0 && (
            <Section title="Open requests">
              <ul className="space-y-2.5 text-sm">
                {requests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-2">
                    <span className="text-muted-foreground">
                      {r.kind === "friend" ? "Friend request" : `Invite to ${r.tabName ?? "a tab"}`}{" "}
                      {r.incoming ? "from" : "to"}
                    </span>
                    <PersonLink id={r.otherUserId} name={r.otherName} />
                    <Time value={r.createdAt} className="text-xs text-muted-foreground" />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Notes targetType="user" targetId={user.id} />
        </div>
      </div>
    </>
  );
}

function Money({ userId }: { userId: string }) {
  const expenses = useQuery(orpc.expenses.list.queryOptions({ input: { userId, limit: FEW } }));
  const payments = useQuery(orpc.settlements.queryOptions({ input: { userId, limit: FEW } }));
  const rules = useQuery(orpc.recurring.rules.queryOptions({ input: { userId, limit: FEW } }));
  return (
    <>
      <Section
        title="Latest expenses"
        description="Paid by them or shared with them"
        flush
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/expenses" search={{ userId }}>
              All {expenses.data ? fmtNumber(expenses.data.total) : ""}
            </Link>
          </Button>
        }
      >
        <DataTable
          rows={expenses.data?.items}
          loading={expenses.isPending}
          rowKey={(e) => e.id}
          columns={expenseColumns()}
          empty={expenses.error?.message ?? "No expenses yet."}
        />
      </Section>
      <Section
        title="Latest payments"
        flush
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/payments" search={{ userId }}>
              All {payments.data ? fmtNumber(payments.data.total) : ""}
            </Link>
          </Button>
        }
      >
        <DataTable
          rows={payments.data?.items}
          loading={payments.isPending}
          rowKey={(s) => s.id}
          columns={paymentColumns()}
          empty={payments.error?.message ?? "No payments yet."}
        />
      </Section>
      <Section
        title="Repeating expenses"
        flush
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/recurring" search={{ userId }}>
              All {rules.data ? fmtNumber(rules.data.total) : ""}
            </Link>
          </Button>
        }
      >
        <DataTable
          rows={rules.data?.items}
          loading={rules.isPending}
          rowKey={(r) => r.id}
          columns={ruleColumns({ owner: false })}
          empty={rules.error?.message ?? "They haven’t set any up."}
        />
      </Section>
    </>
  );
}

function Access({ data, refresh }: { data: UserData; refresh: () => Promise<unknown> }) {
  const { user, sessions, connectedApps, pushSubscriptions } = data;
  return (
    <>
      <Section title="Signed-in devices" flush>
        <DataTable
          rows={sessions}
          rowKey={(s) => s.id}
          first={8}
          empty="Not signed in anywhere."
          columns={[
            {
              key: "device",
              header: "Device",
              cell: (s) => (
                <div className="flex items-center gap-2" title={s.userAgent ?? undefined}>
                  <span className="whitespace-nowrap font-medium">{describeUserAgent(s.userAgent)}</span>
                  {s.impersonatedBy && <Pill tone="warning">An admin</Pill>}
                </div>
              ),
            },
            { key: "active", header: "Last active", cell: (s) => <Time value={s.updatedAt} /> },
            { key: "since", header: "Signed in", cell: (s) => <Time value={s.createdAt} exact="date" /> },
            { key: "expires", header: "Until", cell: (s) => <Time value={s.expiresAt} exact="date" /> },
            {
              key: "revoke",
              header: <span className="sr-only">Actions</span>,
              align: "right",
              cell: (s) => (
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  title="Sign this device out?"
                  description={`${describeUserAgent(s.userAgent)} has to sign in again.`}
                  confirmLabel="Sign out"
                  destructive
                  onConfirm={async () => {
                    await adminRpc.users.revokeSession({ sessionId: s.id });
                    toast.success("Signed out");
                    await refresh();
                  }}
                >
                  Sign out
                </ConfirmButton>
              ),
            },
          ]}
        />
      </Section>

      <Section title="Connected apps" description="Apps that can use this account through MCP" flush>
        <DataTable
          rows={connectedApps}
          rowKey={(a) => a.consentId}
          empty="No apps connected."
          columns={[
            {
              key: "app",
              header: "App",
              cell: (a) => (
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      to="/apps/$clientId"
                      params={{ clientId: a.clientId }}
                      className="font-medium hover:underline"
                    >
                      {a.label}
                    </Link>
                    {a.disabled && <Pill tone="negative">Off</Pill>}
                  </div>
                  {a.host && <div className="text-xs text-muted-foreground">{a.host}</div>}
                </div>
              ),
            },
            {
              key: "scopes",
              header: "May",
              cell: (a) => <span className="text-muted-foreground">{a.scopes.join(", ") || "—"}</span>,
            },
            {
              key: "webhook",
              header: "Live updates",
              cell: (a) =>
                a.webhook ? (
                  <div className="space-y-0.5">
                    <StatusPill code={a.webhook.status} />
                    {a.webhook.disabledReason && (
                      <div className="max-w-60 text-xs text-muted-foreground">{a.webhook.disabledReason}</div>
                    )}
                  </div>
                ) : (
                  <span className="text-muted-foreground">Not used</span>
                ),
            },
            { key: "connected", header: "Connected", cell: (a) => <Time value={a.connectedAt} exact="date" /> },
            {
              key: "revoke",
              header: <span className="sr-only">Actions</span>,
              align: "right",
              cell: (a) => (
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  title={`Disconnect ${a.label}?`}
                  description="It loses access to this account right away. They can connect it again."
                  confirmLabel="Disconnect"
                  destructive
                  onConfirm={async () => {
                    await adminRpc.users.revokeConnectedApp({ userId: user.id, clientId: a.clientId });
                    toast.success("Disconnected");
                    await refresh();
                  }}
                >
                  Disconnect
                </ConfirmButton>
              ),
            },
          ]}
        />
      </Section>

      <Section title="Devices with push" flush>
        <DataTable
          rows={pushSubscriptions}
          rowKey={(p) => p.id}
          empty="Push notifications are off on every device."
          columns={[
            { key: "device", header: "Device", cell: (p) => describeUserAgent(p.userAgent) },
            {
              key: "service",
              header: "Push service",
              cell: (p) => <span className="text-muted-foreground">{p.endpointHost}</span>,
            },
            { key: "since", header: "Turned on", cell: (p) => <Time value={p.createdAt} exact="date" /> },
            {
              key: "remove",
              header: <span className="sr-only">Actions</span>,
              align: "right",
              cell: (p) => (
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  title="Remove this device?"
                  description="It gets no more notifications until they turn push on again."
                  confirmLabel="Remove"
                  destructive
                  onConfirm={async () => {
                    await adminRpc.users.removePushSubscription({ id: p.id });
                    toast.success("Removed");
                    await refresh();
                  }}
                >
                  Remove
                </ConfirmButton>
              ),
            },
          ]}
        />
      </Section>
    </>
  );
}

function Activity({ data }: { data: UserData }) {
  const userId = data.user.id;
  const audit = useQuery(orpc.audit.list.queryOptions({ input: { userId, limit: 25 } }));
  return (
    <>
      <Section
        title="Changes they made"
        flush
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/audit" search={{ userId }}>
              All {audit.data ? fmtNumber(audit.data.total) : ""}
            </Link>
          </Button>
        }
      >
        {audit.isError ? (
          <Empty>{audit.error.message}</Empty>
        ) : (
          <DataTable
            rows={audit.data?.items}
            loading={audit.isPending}
            rowKey={(a) => a.id}
            columns={auditColumns({ people: audit.data?.people ?? {}, user: false })}
            empty="They haven’t changed anything yet."
          />
        )}
      </Section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title="Latest AI calls" flush>
          <DataTable
            rows={data.ai}
            rowKey={(a) => a.id}
            empty="They haven’t used AI."
            columns={[
              {
                key: "outcome",
                header: "Result",
                cell: (a) => (
                  <div className="space-y-0.5">
                    <StatusPill code={a.outcome} />
                    {a.errorMessage && <div className="max-w-64 text-xs text-muted-foreground">{a.errorMessage}</div>}
                  </div>
                ),
              },
              { key: "latency", header: "Took", align: "right", cell: (a) => fmtMs(a.latencyMs) },
              { key: "at", header: "When", cell: (a) => <Time value={a.createdAt} className="text-muted-foreground" /> },
            ]}
          />
        </Section>
        <AdminHistory targetType="user" targetId={userId} />
      </div>
    </>
  );
}

const intlValues = (key: "timeZone" | "currency"): string[] =>
  (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.(key) ?? [];

function EditProfile({ user, refresh }: { user: UserData["user"]; refresh: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="quiet">
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        {open && <EditProfileForm user={user} refresh={refresh} close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function EditProfileForm({
  user,
  refresh,
  close,
}: {
  user: UserData["user"];
  refresh: () => Promise<unknown>;
  close: () => void;
}) {
  const [form, setForm] = useState({
    name: user.name ?? "",
    username: user.username ?? "",
    defaultCurrency: user.defaultCurrency ?? "",
    timezone: user.timezone ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = (key: keyof typeof form) => ({
    id: `edit-${key}`,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        // Only what was changed, so a stale form can't undo what the person did meanwhile.
        const changed = <K extends keyof typeof form>(key: K) =>
          form[key].trim() !== (user[key] ?? "") ? form[key].trim() : undefined;
        const name = changed("name");
        const currency = changed("defaultCurrency")?.toUpperCase();
        const timezone = changed("timezone");
        setBusy(true);
        setError(null);
        try {
          const { changed: saved } = await adminRpc.users.updateProfile({
            userId: user.id,
            username: changed("username"),
            ...(name !== undefined && { name: name || null }),
            ...(currency !== undefined && { defaultCurrency: currency || null }),
            ...(timezone !== undefined && { timezone: timezone || null }),
          });
          if (saved.length) toast.success("Profile saved");
          await refresh();
          close();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Edit profile</DialogTitle>
        <DialogDescription>They see the change right away. It is kept in the admin log.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="edit-name">Name</Label>
          <Input {...field("name")} autoComplete="off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-username">Username</Label>
          <Input {...field("username")} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-defaultCurrency">Currency</Label>
          <Input {...field("defaultCurrency")} list="edit-currencies" maxLength={3} />
          <datalist id="edit-currencies">
            {intlValues("currency").map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-timezone">Timezone</Label>
          <Input {...field("timezone")} list="edit-timezones" />
          <datalist id="edit-timezones">
            {intlValues("timeZone").map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button variant="ghost" onClick={close} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogFooter>
    </form>
  );
}

const DAY = 86_400;
const BAN_LENGTHS = [
  { value: String(DAY), label: "1 day" },
  { value: String(7 * DAY), label: "7 days" },
  { value: String(30 * DAY), label: "30 days" },
  { value: "forever", label: "For good" },
];

function BanDialog({ userId, name, onDone }: { userId: string; name: string; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [length, setLength] = useState("forever");
  const [busy, setBusy] = useState(false);
  const until = length === "forever" ? null : new Date(Date.now() + Number(length) * 1000);
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="destructive">
          <Ban /> Ban
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await authCall(
                authClient.admin.banUser({
                  userId,
                  banReason: reason.trim() || undefined,
                  banExpiresIn: length === "forever" ? undefined : Number(length),
                }),
                `${name} is banned`,
              );
              setOpen(false);
              setReason("");
              await onDone();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Ban {name}?</DialogTitle>
            <DialogDescription>
              They are signed out everywhere and can’t sign in. Their tabs and expenses stay as they are.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="ban-length">For how long</Label>
            <Select value={length} onValueChange={setLength}>
              <SelectTrigger id="ban-length">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BAN_LENGTHS.map((d) => (
                  <SelectItem key={d.value} value={d.value}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {until && <p className="text-xs text-muted-foreground">Until {fmtDate(until)}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="ban-reason">Why</Label>
            <Textarea
              id="ban-reason"
              value={reason}
              maxLength={500}
              placeholder="Only admins see this"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Ban
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
