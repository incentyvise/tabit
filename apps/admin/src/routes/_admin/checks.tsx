import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CircleCheck, XCircle } from "lucide-react";
import { orpc, type AdminData } from "@/lib/orpc";
import { fmtNumber, plural } from "@/lib/format";
import { ErrorState, LoadingBlock, PageHeader, Section } from "@/components/common";
import { RefreshButton } from "@/components/refresh";

export const Route = createFileRoute("/_admin/checks")({
  component: ChecksPage,
});

type Check = AdminData["checks"][number];

function ChecksPage() {
  const query = useQuery({ ...orpc.checks.queryOptions(), refetchOnWindowFocus: false, staleTime: 5 * 60_000 });
  const found = query.data?.filter((c) => c.count > 0) ?? [];
  const clean = query.data?.filter((c) => c.count === 0) ?? [];
  return (
    <>
      <PageHeader
        title="Data checks"
        description="Looks through all tabs for entries that can’t be right. It changes nothing."
        actions={<RefreshButton query={query} />}
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4">
          {found.map((c) => (
            <Problem key={c.id} check={c} />
          ))}
          <Section title={found.length ? "Fine" : "Everything adds up"}>
            <ul className="grid gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
              {clean.map((c) => (
                <li key={c.id} className="flex items-start gap-2" title={c.why}>
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-positive-text" />
                  <span>
                    <span className="text-muted-foreground">None: </span>
                    {c.title}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}

function Problem({ check }: { check: Check }) {
  const Icon = check.severity === "error" ? XCircle : AlertTriangle;
  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <Icon
            className={`size-5 shrink-0 ${check.severity === "error" ? "text-danger-text" : "text-negative-text"}`}
            aria-label={check.severity === "error" ? "Error" : "Warning"}
          />
          {check.title}
          <span className="font-sans text-sm font-normal text-muted-foreground">{fmtNumber(check.count)}</span>
        </span>
      }
      description={check.why}
      flush
    >
      <ul className="divide-y divide-border-subtle border-t border-border-subtle">
        {check.findings.map((f, i) => {
          const body = (
            <>
              <span className="min-w-0 flex-1 truncate font-medium">{f.label || "Untitled"}</span>
              <span className="text-muted-foreground">{f.detail}</span>
            </>
          );
          const className = "flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-foreground/4";
          return (
            <li key={i}>
              {f.expenseId ? (
                <Link to="/expenses/$expenseId" params={{ expenseId: f.expenseId }} className={className}>
                  {body}
                </Link>
              ) : f.tabId ? (
                <Link to="/tabs/$tabId" params={{ tabId: f.tabId }} className={className}>
                  {body}
                </Link>
              ) : f.userId ? (
                <Link to="/users/$userId" params={{ userId: f.userId }} className={className}>
                  {body}
                </Link>
              ) : (
                <div className={className}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {check.count > check.findings.length && (
        <p className="border-t border-border-subtle px-5 py-3 text-[13px] text-muted-foreground">
          And {plural(check.count - check.findings.length, "more", "more")}.
        </p>
      )}
    </Section>
  );
}
