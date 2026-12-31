import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { downloadCsv, EXPORT_LIMIT, fetchAll, toCsv, type CsvValue } from "@/lib/csv";
import { fmtNumber } from "@/lib/format";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/lib/list-search";
import { cn } from "@/lib/utils";
import { Empty, ErrorState } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Numbers line up on the right. */
  align?: "right";
  className?: string;
  /** Sort key of the list, when it can be sorted by this column. */
  sort?: string;
};

export type Sorting = {
  sort: string;
  dir: "asc" | "desc";
  onSort: (sort: string, dir: "asc" | "desc") => void;
};

/**
 * A table. To make a row a link, give the link in its main cell the
 * `row-link` class; other links and buttons in the row need `relative z-10`.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty = "Nothing here yet.",
  loading,
  stale,
  sorting,
  first,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  empty?: ReactNode;
  loading?: boolean;
  /** Dims the rows while newer ones load. */
  stale?: boolean;
  sorting?: Sorting;
  /** Shows only this many rows until asked for the rest. */
  first?: number;
}) {
  const [all, setAll] = useState(false);
  const more = !all && first && rows && rows.length > first ? rows.length : 0;
  const visible = more ? rows?.slice(0, first) : rows;
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-sm transition-opacity", stale && "opacity-50")} aria-busy={loading || stale}>
        <thead>
          <tr className="text-left text-[13px] text-muted-foreground">
            {columns.map((c) => {
              const active = sorting && c.sort === sorting.sort;
              const Arrow = sorting?.dir === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sorting.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn(
                    "whitespace-nowrap px-3 py-2 font-medium first:pl-5 last:pr-5",
                    c.align === "right" && "text-right",
                    c.className,
                  )}
                >
                  {sorting && c.sort ? (
                    <button
                      type="button"
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md hover:text-foreground",
                        active && "text-foreground",
                      )}
                      onClick={() => sorting.onSort(c.sort!, active && sorting.dir === "desc" ? "asc" : "desc")}
                    >
                      {c.header}
                      <Arrow className={cn("size-3.5", !active && "invisible")} />
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading &&
            Array.from({ length: 6 }, (_, i) => (
              <tr key={i} className="border-t border-border-subtle">
                {columns.map((c) => (
                  <td key={c.key} className="px-3 py-3.5 first:pl-5 last:pr-5">
                    <Skeleton className="h-4 w-full max-w-28" />
                  </td>
                ))}
              </tr>
            ))}
          {!loading &&
            visible?.map((row) => (
              <tr
                key={rowKey(row)}
                className="relative border-t border-border-subtle has-[.row-link]:hover:bg-foreground/4 has-[.row-link:focus-visible]:bg-foreground/6"
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-3 py-2.5 first:pl-5 last:pr-5",
                      c.align === "right" && "whitespace-nowrap text-right tabular-nums",
                      c.className,
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      {!loading && rows?.length === 0 && <Empty>{empty}</Empty>}
      {more > 0 && (
        <div className="border-t border-border-subtle px-2 py-2">
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            Show all {fmtNumber(more)}
          </Button>
        </div>
      )}
    </div>
  );
}

type ListQuery<T> = {
  data: { items: T[]; total: number } | undefined;
  error: unknown;
  isPending: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

type ListState = { page?: number; size?: number; sort?: string; dir?: "asc" | "desc" };

/** A server-paged table whose sorting and paging live in the URL. */
export function ListTable<T>({
  query,
  columns,
  rowKey,
  empty,
  state,
  defaultSort,
  onChange,
}: {
  query: ListQuery<T>;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  state: ListState;
  defaultSort?: string;
  onChange: (patch: ListState) => void;
}) {
  if (query.error && !query.data) {
    return (
      <div className="p-3">
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  return (
    <>
      <DataTable
        columns={columns}
        rows={query.data?.items}
        rowKey={rowKey}
        empty={empty}
        loading={query.isPending}
        stale={query.isPlaceholderData}
        sorting={
          defaultSort
            ? {
                sort: state.sort ?? defaultSort,
                dir: state.dir ?? "desc",
                onSort: (sort, dir) => onChange({ sort, dir }),
              }
            : undefined
        }
      />
      <Pagination state={state} total={query.data?.total} onChange={onChange} />
    </>
  );
}

export function Pagination({
  state,
  total,
  onChange,
}: {
  state: ListState;
  total: number | undefined;
  onChange: (patch: ListState) => void;
}) {
  if (!total) return null;
  const size = state.size ?? DEFAULT_PAGE_SIZE;
  const page = state.page ?? 1;
  const pages = Math.ceil(total / size);
  const first = (page - 1) * size + 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-5 py-3 text-[13px] text-muted-foreground">
      <span className="tabular-nums">
        {first > total
          ? `Page ${page} is past the end`
          : `${fmtNumber(first)} to ${fmtNumber(Math.min(page * size, total))} of ${fmtNumber(total)}`}
      </span>
      <div className="flex items-center gap-2">
        <Select value={String(size)} onValueChange={(v) => onChange({ size: Number(v), page: undefined })}>
          <SelectTrigger className="h-8 w-auto text-[13px]" aria-label="Rows per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((s) => (
              <SelectItem key={s} value={String(s)}>
                {s} rows
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onChange({ page: page - 1 > 1 ? Math.min(page - 1, pages) : undefined })}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next page"
          disabled={page >= pages}
          onClick={() => onChange({ page: page + 1 })}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

/** Downloads everything the filters match, not only the page on screen. */
export function ExportButton<T>({
  name,
  total,
  fetchPage,
  columns,
}: {
  name: string;
  total: number | undefined;
  fetchPage: (page: { limit: number; offset: number }) => Promise<{ items: T[]; total: number }>;
  columns: Array<[header: string, value: (row: T) => CsvValue]>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="quiet"
      disabled={busy || !total}
      title={total && total > EXPORT_LIMIT ? `The first ${fmtNumber(EXPORT_LIMIT)} rows` : undefined}
      onClick={async () => {
        setBusy(true);
        try {
          const all = await fetchAll(fetchPage);
          downloadCsv(name, toCsv(columns.map(([h]) => h), all.items.map((row) => columns.map(([, value]) => value(row)))));
          toast.success(
            all.total > all.items.length
              ? `Exported the first ${fmtNumber(all.items.length)} of ${fmtNumber(all.total)} rows`
              : `Exported ${fmtNumber(all.items.length)} rows`,
          );
        } catch (err) {
          toast.error(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Download />} Export
    </Button>
  );
}
