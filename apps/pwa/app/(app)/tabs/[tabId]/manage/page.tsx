import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "@/lib/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useHoldUpdates } from "@/lib/update-guard";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormPageSkeleton } from "@/components/page-skeletons";
import { toast } from "sonner";
import { useNavTitle } from "../../../context/nav-title-context";
import {
  parseCsvFile,
  validateRow,
  buildExpensePayload,
  getMemberColumnDisplayName,
  existingExpenseKeys,
  isDuplicateRow,
  defaultColumnMapping,
  isNewPlaceholderKey,
  newPlaceholderKey,
  type ImportPerson,
  type ParsedCsv,
  type ParsedCsvRow,
} from "@/lib/csv-import";
import { Upload, FileSpreadsheet, ExternalLink, Download, Loader2 } from "lucide-react";
import { downloadExport } from "@/lib/data-export";
import { appConfig } from "@/src/config";
import { UserAvatar } from "@/components/user-avatar";
import { getDisplayName } from "@/lib/display-name";
import { formatAmount } from "@/lib/format-amount";
import { formatAbsoluteDate } from "@/lib/format-date";
import { CURATED_CURRENCIES, getCurrency } from "shared";
import { expensesAllQuery, tabQuery } from "@/lib/queries";

export function TabManagePage() {
  const { tabId } = useParams<{ tabId: string }>();
  const tabIdOrEmpty = tabId ?? "";
  const { data: session } = authClient.useSession();
  const setNavTitle = useNavTitle();

  const { data: tab, isPending: tabPending } = useQuery(
    tabQuery(tabIdOrEmpty),
  );

  const currentUserId = session?.user?.id ?? "";
  const tabCurrency = tab?.currency ?? "USD";
  const isMember = tab?.members?.some((m) => m.userId === currentUserId);

  useEffect(() => {
    setNavTitle?.({
      title: "Manage tab",
      backHref: `/tabs/${tabIdOrEmpty}`,
    });
  }, [setNavTitle, tabIdOrEmpty]);

  if (!tabIdOrEmpty) return null;

  if (tabPending) {
    return <FormPageSkeleton />;
  }

  if (!tab) {
    return (
      <div className="p-4">
        <div className="mx-auto max-w-md">
          <Alert variant="destructive">
            <AlertDescription>
              Tab not found or you don't have access.
            </AlertDescription>
          </Alert>
          <Button variant="outline" className="mt-4" asChild>
            <Link to="/tabs">Go back</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!isMember) {
    return (
      <div className="p-4">
        <div className="mx-auto max-w-md">
          <Alert variant="destructive">
            <AlertDescription>
              You are not a member of this tab.
            </AlertDescription>
          </Alert>
          <Button variant="outline" className="mt-4" asChild>
            <Link to={`/tabs/${tabIdOrEmpty}`}>Back to tab</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="mx-auto max-w-md space-y-6">
        <SetCurrencyForm
          tabIdOrEmpty={tabIdOrEmpty}
          currentCurrency={tabCurrency}
        />
        {!tab.isDirect && (
          <>
            <RenameTabForm
              tabIdOrEmpty={tabIdOrEmpty}
              currentName={tab.name}
                />
            <ImportCsvForm
              tabIdOrEmpty={tabIdOrEmpty}
              tabCurrency={tabCurrency}
              members={tab.members}
              placeholders={tab.participants.filter(
                (p) => p.kind === "placeholder",
              )}
              currentUserId={currentUserId}
                />
          </>
        )}
        <ExportCsvCard tabIdOrEmpty={tabIdOrEmpty} />
      </div>
    </div>
  );
}

function ExportCsvCard({ tabIdOrEmpty }: { tabIdOrEmpty: string }) {
  const [loading, setLoading] = useState(false);

  async function handleExport() {
    setLoading(true);
    const error = await downloadExport(
      `/export/tabs/${encodeURIComponent(tabIdOrEmpty)}`,
      "tabit-tab.csv",
    );
    setLoading(false);
    if (error) toast.error(error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Export as spreadsheet</CardTitle>
        <CardDescription>
          Download every expense and payment in this tab as a CSV file, with
          one column per person. It uses Splitwise&apos;s format, so it opens
          in any spreadsheet and imports into {appConfig.name} or other apps.
          To download all your tabs at once, go to your profile.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          variant="outline"
          className="w-full"
          onClick={handleExport}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Download className="mr-2 h-4 w-4" />
          )}
          {loading ? "Preparing..." : "Download CSV"}
        </Button>
      </CardContent>
    </Card>
  );
}

function RenameTabForm({
  tabIdOrEmpty,
  currentName,
  onSuccess,
}: {
  tabIdOrEmpty: string;
  currentName: string;
  onSuccess?: () => void;
}) {
  const [name, setName] = useState(currentName);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(currentName);
  }, [currentName]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const result = await api.tabs.update(tabIdOrEmpty, {
      name: name.trim(),
    });

    if (result.success) {
      toast.success("Tab renamed");
      onSuccess?.();
    } else {
      setError(result.error ?? "Failed to rename tab");
    }
    setLoading(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rename tab</CardTitle>
        <CardDescription>
          Change the name of this tab. All members will see the new name.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Trip to NYC"
              required
              disabled={loading}
              autoComplete="off"
              maxLength={100}
            />
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Button
            type="submit"
            disabled={loading || name.trim() === currentName}
          >
            {loading ? "Saving..." : "Save"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SetCurrencyForm({
  tabIdOrEmpty,
  currentCurrency,
  onSuccess,
}: {
  tabIdOrEmpty: string;
  currentCurrency: string;
  onSuccess?: () => void;
}) {
  const [currency, setCurrency] = useState(currentCurrency);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCurrency(currentCurrency);
  }, [currentCurrency]);

  async function handleCurrencyChange(value: string) {
    setCurrency(value);
    setLoading(true);
    setError(null);

    const result = await api.tabs.update(tabIdOrEmpty, { currency: value });

    setLoading(false);
    if (result.success) {
      toast.success("Currency updated");
      onSuccess?.();
    } else {
      setError(result.error ?? "Failed to update currency");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Expense currency</CardTitle>
        <CardDescription>
          Set the currency for expenses in this tab. All members can change
          this.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="space-y-2">
            <Select
              value={currency}
              onValueChange={handleCurrencyChange}
              disabled={loading}
            >
              <SelectTrigger id="tab-currency">
                <SelectValue placeholder="Select currency" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {CURATED_CURRENCIES.map((code) => {
                  const c = getCurrency(code);
                  return (
                    <SelectItem key={code} value={code}>
                      {code} - {c?.name ?? code} ({c?.symbol ?? ""})
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

type TabMemberUser = {
  id: string;
  email: string;
  name: string | null;
  username?: string | null;
};

type TabMember = {
  userId: string;
  role: string;
  user: TabMemberUser;
};

function ImportCsvForm({
  tabIdOrEmpty,
  tabCurrency = "USD",
  members,
  placeholders: tabPlaceholders,
  currentUserId,
  onSuccess,
}: {
  tabIdOrEmpty: string;
  tabCurrency?: string;
  members: TabMember[];
  placeholders: { id: string; displayName: string }[];
  currentUserId: string;
  onSuccess?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const [step, setStep] = useState<"upload" | "map" | "preview">("upload");
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [columnToUserId, setColumnToUserId] = useState<Record<string, string>>(
    {},
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewFilter, setPreviewFilter] = useState<
    "all" | "duplicate" | "error"
  >("all");
  useHoldUpdates(parsed !== null || loading);

  // The tab may not have refetched yet (or the refetch failed) when the import
  // is tried again, so remember the placeholders made here.
  const [createdPlaceholders, setCreatedPlaceholders] = useState<
    { id: string; displayName: string }[]
  >([]);
  const placeholders = [
    ...tabPlaceholders,
    ...createdPlaceholders.filter(
      (c) => !tabPlaceholders.some((p) => p.id === c.id),
    ),
  ];

  const { data: expensesResult, isFetching: expensesFetching } = useQuery({
    ...expensesAllQuery(tabIdOrEmpty),
    enabled: step === "preview" && !!tabIdOrEmpty,
  });
  const existingExpenses = expensesResult?.expenses ?? [];

  const people: ImportPerson[] = [
    ...members.map((m) => ({
      key: m.userId,
      label: getDisplayName(m.user, currentUserId),
      isPlaceholder: false,
    })),
    ...placeholders.map((p) => ({
      key: p.id,
      label: `${p.displayName} (placeholder)`,
      isPlaceholder: true,
    })),
    ...(parsed?.memberColumns ?? []).map((col) => ({
      key: newPlaceholderKey(col),
      label: getMemberColumnDisplayName(col),
      isPlaceholder: true,
    })),
  ];
  const personByKey = new Map(people.map((p) => [p.key, p]));
  const newPlaceholderColumns = (parsed?.memberColumns ?? []).filter((col) =>
    isNewPlaceholderKey(columnToUserId[col] ?? ""),
  );
  const youAreMapped = Object.values(columnToUserId).includes(currentUserId);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const text = await file.text();
    const result = parseCsvFile(text);
    setParsed(result);
    if (result.errors.length > 0) {
      setError(result.errors.join(". "));
    } else if (result.rows.length === 0) {
      setError("No data rows found in CSV");
    } else {
      setColumnToUserId(
        defaultColumnMapping(result.memberColumns, [
          ...members,
          ...placeholders.map((p) => ({
            userId: p.id,
            user: { name: p.displayName },
          })),
        ]),
      );
      setStep("map");
    }
    e.target.value = "";
  }

  function handleColumnMapping(columnHeader: string, userId: string) {
    setColumnToUserId((prev) => {
      const next = { ...prev };
      if (userId === "__skip__") {
        delete next[columnHeader];
      } else {
        next[columnHeader] = userId;
      }
      return next;
    });
  }

  function handleBackToUpload() {
    setStep("upload");
    setParsed(null);
    setColumnToUserId({});
    setError(null);
  }

  function handleBackToMap() {
    setStep("map");
    setError(null);
  }

  async function handlePreviewClick() {
    // Duplicate detection must run against the current ledger, not a cached copy.
    try {
      await queryClient.fetchQuery({
        ...expensesAllQuery(tabIdOrEmpty),
        staleTime: 0,
      });
    } catch {
      setError("Couldn't load existing expenses to check for duplicates");
      return;
    }
    setStep("preview");
  }

  const validRows = parsed
    ? parsed.rows.map((row) => ({
        row,
        validation: validateRow(row, columnToUserId),
      }))
    : [];

  const existingKeys = existingExpenseKeys(existingExpenses, tabCurrency);
  const isDuplicate = (row: ParsedCsvRow) =>
    isDuplicateRow(row, existingKeys, tabCurrency);

  const sortedRows = [...validRows].sort((a, b) => {
    const da = a.row.date?.getTime() ?? 0;
    const db = b.row.date?.getTime() ?? 0;
    return db - da;
  });

  const filteredRows =
    previewFilter === "all"
      ? sortedRows
      : previewFilter === "duplicate"
        ? sortedRows.filter((r) => r.validation.valid && isDuplicate(r.row))
        : sortedRows.filter((r) => !r.validation.valid);

  const importableCount = validRows.filter(
    (r) => r.validation.valid && !isDuplicate(r.row),
  ).length;
  const duplicateCount = validRows.filter(
    (r) => r.validation.valid && isDuplicate(r.row),
  ).length;
  const errorCount = validRows.filter((r) => !r.validation.valid).length;

  const rowCurrency = (row: ParsedCsvRow) =>
    (row.currency ?? tabCurrency).toUpperCase();

  /** person -> currency -> net. Splitwise keeps each currency separate. */
  const balanceByUser = (() => {
    const map: Record<string, Record<string, number>> = {};
    const add = (row: ParsedCsvRow, key: string, delta: number) => {
      const byCurrency = (map[key] ??= {});
      const currency = rowCurrency(row);
      byCurrency[currency] = (byCurrency[currency] ?? 0) + delta;
    };
    for (const { row, validation } of validRows) {
      if (
        !validation.valid ||
        !validation.splits ||
        !validation.payerUserId ||
        isDuplicate(row)
      )
        continue;
      for (const s of validation.splits) {
        add(row, s.userId, -s.amount);
      }
      add(row, validation.payerUserId, row.cost);
    }
    return map;
  })();
  const hasOtherCurrencies = validRows.some(
    ({ row, validation }) =>
      validation.valid && rowCurrency(row) !== tabCurrency,
  );

  async function handleImport() {
    if (!parsed || importableCount === 0) return;
    setLoading(true);
    setError(null);

    const rowsToImport = validRows.filter(
      (r) => r.validation.valid && !isDuplicate(r.row),
    );
    const usedKeys = new Set(
      rowsToImport.flatMap(({ validation }) => [
        validation.payerUserId,
        ...(validation.splits ?? []).map((s) => s.userId),
      ]),
    );

    // Placeholders have to exist before expenses can point at them. Each one is
    // saved to the mapping as it's made, so trying again doesn't add it twice.
    const mapping = { ...columnToUserId };
    const placeholderIds = new Set(placeholders.map((p) => p.id));
    for (const col of newPlaceholderColumns) {
      if (!usedKeys.has(newPlaceholderKey(col))) continue;
      const displayName = getMemberColumnDisplayName(col).slice(0, 80);
      const created = await api.tabs.createPlaceholder(
        tabIdOrEmpty,
        displayName,
      );
      if (!created.success) {
        setLoading(false);
        setError(
          `Couldn't add ${getMemberColumnDisplayName(col)} to the tab: ${created.error}`,
        );
        return;
      }
      mapping[col] = created.participantId;
      placeholderIds.add(created.participantId);
      setColumnToUserId({ ...mapping });
      setCreatedPlaceholders((prev) => [
        ...prev,
        { id: created.participantId, displayName },
      ]);
    }

    const expenses = rowsToImport.map(({ row }) =>
      buildExpensePayload(row, validateRow(row, mapping), placeholderIds),
    );

    const result = await api.expenses.createBulk(tabIdOrEmpty, expenses);

    setLoading(false);
    if (!result.success) {
      setError(result.error ?? "Import failed");
      return;
    }
    if ((result.imported ?? 0) > 0) {
      toast.success(
        `Imported ${result.imported} expense${(result.imported ?? 0) !== 1 ? "s" : ""}`,
      );
      onSuccess?.();
      handleBackToUpload();
    }
    if ((result.failed ?? 0) > 0) {
      setError(
        `Failed to import ${result.failed} expense${(result.failed ?? 0) !== 1 ? "s" : ""}${result.errors?.length ? `: ${result.errors.slice(0, 3).join("; ")}` : ""}`,
      );
    }
  }

  const splitwiseExportUrl =
    "https://feedback.splitwise.com/knowledgebase/articles/88333-how-do-i-export-my-transactions-to-a-spreadsheet-o";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import from Splitwise</CardTitle>
        <CardDescription>
          Export a group or friend as spreadsheet from Splitwise, then upload
          the CSV.{" "}
          <a
            href={splitwiseExportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-foreground underline underline-offset-2 hover:bg-muted/50 transition-colors"
          >
            How to export from Splitwise
            <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </a>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={handleFileSelect}
        />

        {step === "upload" && (
          <div className="space-y-4">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="mr-2 h-4 w-4" />
              Choose CSV file
            </Button>
            <p className="text-xs text-muted-foreground">
              Splitwise format: Date, Description, Category, Cost, Currency,
              then one column per person (positive = paid, negative = owes).
            </p>
          </div>
        )}

        {step === "map" && parsed && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <FileSpreadsheet className="h-4 w-4" />
              {parsed.rows.length} row{parsed.rows.length !== 1 ? "s" : ""}{" "}
              found
            </div>
            <div className="space-y-2">
              <Label>Who is who?</Label>
              <p className="text-xs text-muted-foreground">
                People who haven't joined yet are added as placeholders. Once
                they join, the tab owner can merge each one into their account.
              </p>
              {parsed.memberColumns.map((col) => (
                <div key={col} className="flex items-center gap-2">
                  <span className="min-w-[100px] truncate text-sm" title={col}>
                    {getMemberColumnDisplayName(col)}
                  </span>
                  <Select
                    value={columnToUserId[col] ?? "__skip__"}
                    onValueChange={(v) => handleColumnMapping(col, v)}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Skip" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={newPlaceholderKey(col)}>
                        Add as placeholder
                      </SelectItem>
                      <SelectItem value="__skip__">Skip</SelectItem>
                      {people
                        .filter((p) => !isNewPlaceholderKey(p.key))
                        .map((p) => (
                          <SelectItem key={p.key} value={p.key}>
                            <span className="flex items-center gap-2">
                              <UserAvatar userId={p.key} size="xs" />
                              {p.label}
                            </span>
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            {!youAreMapped && (
              <Alert>
                <AlertDescription>
                  We couldn't tell which person is you. If you're in this file,
                  pick yourself next to your name.
                </AlertDescription>
              </Alert>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleBackToUpload}>
                Back
              </Button>
              <Button
                onClick={handlePreviewClick}
                disabled={parsed.memberColumns.length === 0}
              >
                Preview
              </Button>
            </div>
          </div>
        )}

        {step === "preview" && parsed && (
          <Dialog
            open={true}
            onOpenChange={(open) => !open && handleBackToMap()}
          >
            <DialogContent className="flex max-h-[95vh] max-w-[90vw] flex-col overflow-hidden rounded-lg">
              <DialogHeader>
                <DialogTitle>Import preview</DialogTitle>
              </DialogHeader>
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
                <div className="shrink-0 flex flex-wrap gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewFilter("all")}
                    className={
                      previewFilter === "all"
                        ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                        : ""
                    }
                  >
                    All ({validRows.length})
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewFilter("duplicate")}
                    className={
                      previewFilter === "duplicate"
                        ? "border-warning bg-warning text-white hover:bg-warning/90"
                        : ""
                    }
                  >
                    Duplicates ({duplicateCount})
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewFilter("error")}
                    className={
                      previewFilter === "error"
                        ? "border-destructive bg-destructive text-white hover:bg-destructive/90"
                        : ""
                    }
                  >
                    Errors ({errorCount})
                  </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted/80">
                      <tr>
                        <th className="px-2 py-1.5 text-left font-medium">
                          Date
                        </th>
                        <th className="px-2 py-1.5 text-left font-medium">
                          Description
                        </th>
                        <th className="px-2 py-1.5 text-right font-medium">
                          Cost
                        </th>
                        <th className="px-2 py-1.5 text-left font-medium">
                          Who owes
                        </th>
                        <th className="px-2 py-1.5 text-left font-medium">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map(({ row, validation }) => (
                        <tr
                          key={row.rowIndex}
                          className={
                            !validation.valid
                              ? "border-t border-border bg-destructive/10"
                              : isDuplicate(row)
                                ? "border-t border-border bg-warning/10"
                                : "border-t border-border"
                          }
                        >
                          <td className="w-20 shrink-0 px-2 py-1.5">
                            {row.date ? formatAbsoluteDate(row.date) : "-"}
                          </td>
                          <td className="min-w-0 wrap-break-word px-2 py-1.5">
                            {row.description || "-"}
                          </td>
                          <td className="w-16 shrink-0 px-2 py-1.5 text-right">
                            {formatAmount(row.cost, rowCurrency(row))}
                          </td>
                          <td className="min-w-0 wrap-break-word px-2 py-1.5">
                            {validation.valid && validation.splits
                              ? validation.splits
                                  .filter(
                                    (s) =>
                                      s.amount > 0 &&
                                      s.userId !== validation.payerUserId,
                                  )
                                  .map((s) => {
                                    const owee = personByKey.get(s.userId);
                                    const payer = personByKey.get(
                                      validation.payerUserId ?? "",
                                    );
                                    return owee && payer
                                      ? `${owee.label} ${owee.key === currentUserId ? "owe" : "owes"} ${payer.label} ${formatAmount(s.amount, rowCurrency(row))}`
                                      : null;
                                  })
                                  .filter(Boolean)
                                  .join("; ") || "-"
                              : "-"}
                          </td>
                          <td className="min-w-0 wrap-break-word px-2 py-1.5">
                            {!validation.valid ? (
                              <span className="text-destructive">
                                {validation.error || "Error"}
                              </span>
                            ) : isDuplicate(row) ? (
                              <span className="text-warning">Duplicate</span>
                            ) : (
                              <span className="text-positive">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="shrink-0 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                  <p className="mb-1.5 font-medium text-muted-foreground">
                    Balance per person
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {people
                      .filter((p) => balanceByUser[p.key] !== undefined)
                      .map((p) => (
                        <div key={p.key} className="flex items-center gap-1.5">
                          <UserAvatar userId={p.key} size="xs" />
                          <span>
                            {p.label}:{" "}
                            {Object.entries(balanceByUser[p.key] ?? {}).map(
                              ([currency, net], i) => {
                                // Avoid "-0.00" from adding up cents.
                                const bal = Math.round(net * 100) / 100;
                                return (
                                  <span
                                    key={currency}
                                    className={
                                      bal > 0
                                        ? "text-positive"
                                        : bal < 0
                                          ? "text-destructive"
                                          : ""
                                    }
                                  >
                                    {i > 0 ? ", " : ""}
                                    {`${bal > 0 ? "+" : bal < 0 ? "-" : ""}${formatAmount(Math.abs(bal), currency)}`}
                                  </span>
                                );
                              },
                            )}
                          </span>
                        </div>
                      ))}
                    {Object.keys(balanceByUser).length === 0 && (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </div>
                </div>
                {hasOtherCurrencies && (
                  <p className="shrink-0 text-xs text-muted-foreground">
                    Other currencies are converted to {tabCurrency} at each
                    expense's date, so totals can differ slightly from
                    Splitwise.
                  </p>
                )}
                {(errorCount > 0 || duplicateCount > 0) && (
                  <p className="shrink-0 text-xs text-muted-foreground">
                    {errorCount > 0 && (
                      <>
                        <span className="text-destructive">
                          {errorCount} row{errorCount !== 1 ? "s" : ""} with
                          errors
                        </span>{" "}
                        will be skipped. Fix them in your CSV or adjust column
                        mapping.
                        {duplicateCount > 0 && " "}
                      </>
                    )}
                    {duplicateCount > 0 && (
                      <span className="text-warning">
                        {duplicateCount} duplicate
                        {duplicateCount !== 1 ? "s" : ""} (already in tab) will
                        be skipped.
                      </span>
                    )}
                  </p>
                )}
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
              </div>
              <DialogFooter className="flex justify-end gap-2">
                <Button variant="outline" onClick={handleBackToMap}>
                  Back
                </Button>
                <Button
                  onClick={handleImport}
                  disabled={
                    loading || expensesFetching || importableCount === 0
                  }
                >
                  {loading
                    ? "Importing..."
                    : `Import ${importableCount} expense${importableCount !== 1 ? "s" : ""}`}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </CardContent>
    </Card>
  );
}
