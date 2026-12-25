import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, ExternalLink, FileUp, UserRoundX } from "lucide-react";
import { OptionRow } from "@/components/choice";
import { Face, type Person } from "@/components/face";
import { IconBubble, Notice } from "@/components/rows";
import { ScreenFooter, SectionTitle } from "@/components/screen";
import { Sheet, useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  defaultColumnMapping,
  existingExpenseKeys,
  getMemberColumnDisplayName,
  isDuplicateRow,
  isNewPlaceholderKey,
  newPlaceholderKey,
  parseCsvFile,
  validateRow,
  type ParsedCsv,
} from "@/lib/csv-import";
import { useParams } from "@/lib/navigation";
import { expensesAllQuery } from "@/lib/queries";
import { useHoldUpdates } from "@/lib/update-guard";
import { TabScreen } from "../tab-screen";
import { useTab } from "../use-tab";
import { ImportPreview, type CheckedRow, type ImportPeople } from "./preview";

const HOW_TO_EXPORT_URL =
  "https://feedback.splitwise.com/knowledgebase/articles/88333-how-do-i-export-my-transactions-to-a-spreadsheet-o";

type ImportFile = { name: string; csv: ParsedCsv };
type NewPerson = { id: string; displayName: string };

export function TabImportPage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const view = useTab(tabId);
  const { currency, people, userId } = view;
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const matchSheet = useSheet("match");
  const previewSheet = useSheet("preview");

  const [file, setFile] = useState<ImportFile | null>(null);
  /** CSV column -> user id, participant id or "new:…". Missing: skipped. */
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [matching, setMatching] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useHoldUpdates(file !== null);

  // The tab may not have refetched yet (or the refetch failed) when the import
  // is tried again, so remember the people added here.
  const [created, setCreated] = useState<NewPerson[]>([]);
  const known = useMemo((): Array<{ key: string; name: string; username: string | null; person: Person }> => {
    const inTab = people.map((p) => ({
      key: p.userId ?? p.participantId,
      name: p.name,
      username: p.username,
      person: p.person,
    }));
    return [
      ...inTab,
      ...created
        .filter((c) => !inTab.some((p) => p.key === c.id))
        .map((c) => ({
          key: c.id,
          name: c.displayName,
          username: null,
          person: { id: c.id, name: c.displayName, placeholder: true },
        })),
    ];
  }, [people, created]);

  const columns = file?.csv.memberColumns ?? [];
  const lookup = useMemo((): ImportPeople => {
    const map: ImportPeople = new Map(known.map((p) => [p.key, { name: p.name, person: p.person }]));
    for (const col of file?.csv.memberColumns ?? []) {
      const name = getMemberColumnDisplayName(col);
      const key = newPlaceholderKey(col);
      map.set(key, { name, person: { id: key, name, placeholder: true } });
    }
    return map;
  }, [known, file]);

  const existing = useQuery({ ...expensesAllQuery(tabId), enabled: previewSheet.open });
  const rows = useMemo((): CheckedRow[] => {
    if (!file) return [];
    const keys = existingExpenseKeys(existing.data?.expenses ?? [], currency);
    return file.csv.rows
      .map((row): CheckedRow => {
        const validation = validateRow(row, mapping);
        return {
          row,
          validation,
          state: !validation.valid
            ? "error"
            : isDuplicateRow(row, keys, currency)
              ? "duplicate"
              : "new",
        };
      })
      .sort((a, b) => (b.row.date?.getTime() ?? 0) - (a.row.date?.getTime() ?? 0));
  }, [file, mapping, existing.data, currency]);

  async function readFile(picked: File) {
    setError(null);
    let csv: ParsedCsv;
    try {
      csv = parseCsvFile(await picked.text());
    } catch {
      setError("We couldn’t read that file.");
      return;
    }
    const problem =
      csv.errors.length > 0
        ? csv.errors.join(". ")
        : csv.rows.length === 0
          ? "There are no expenses in that file."
          : csv.memberColumns.length === 0
            ? "There are no people in that file."
            : null;
    if (problem) {
      setError(problem);
      return;
    }
    setFile({ name: picked.name, csv });
    setMapping(
      defaultColumnMapping(
        csv.memberColumns,
        view.tab
          ? [
              ...view.tab.members,
              ...known
                .filter((p) => p.person.placeholder)
                .map((p) => ({ userId: p.key, user: { name: p.name } })),
            ]
          : [],
      ),
    );
  }

  async function openPreview() {
    setChecking(true);
    setError(null);
    try {
      // Duplicates are looked for in what's in the tab now, not in a saved copy.
      await queryClient.fetchQuery({ ...expensesAllQuery(tabId), staleTime: 0 });
      previewSheet.show();
    } catch {
      setError("We couldn’t check what’s already in this tab. Try again.");
    } finally {
      setChecking(false);
    }
  }

  const matchingName = getMemberColumnDisplayName(matching);
  function pick(key: string | null) {
    setMapping(({ [matching]: _, ...rest }) => (key ? { ...rest, [matching]: key } : rest));
    matchSheet.close();
  }

  return (
    <TabScreen
      view={view}
      title="Import from Splitwise"
      subtitle={file ? "Step 1 of 2" : view.title}
      backHref={`/tabs/${tabId}/manage`}
      footer={
        !view.tab?.isDirect && (
        <ScreenFooter>
          {file ? (
            <Button size="lg" disabled={checking} onClick={() => void openPreview()}>
              {checking && <Spinner size="sm" className="border-white border-t-transparent" />}
              Preview import
            </Button>
          ) : (
            <Button size="lg" onClick={() => fileInput.current?.click()}>
              <FileUp />
              Choose CSV file
            </Button>
          )}
        </ScreenFooter>
        )
      }
    >
      {(tab) => (
        <>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            aria-label="Splitwise CSV file"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              // Lets the same file be picked again after a fix.
              e.target.value = "";
              if (picked) void readFile(picked);
            }}
          />
          {tab.isDirect ? (
            <p className="px-1 pt-4 text-muted-foreground">
              Imports go into a group tab. Start one for you two, then import there.
            </p>
          ) : file ? (
            <>
              <div className="mt-2 flex min-h-[58px] items-center gap-3 rounded-[20px] bg-positive-panel py-2 pl-4 pr-2">
                <Check size={20} className="shrink-0 text-[#6fd3a2]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{file.name}</p>
                  <p className="text-sm text-[#a9dcc3]">
                    {count(file.csv.rows.length, "expense")}, {count(columns.length, "person", "people")}
                  </p>
                </div>
                <Button variant="link" size="inline" onClick={() => fileInput.current?.click()}>
                  Replace
                </Button>
              </div>
              <SectionTitle>Who is who?</SectionTitle>
              {columns.map((col) => {
                const name = getMemberColumnDisplayName(col);
                const key = mapping[col];
                const match = key ? lookup.get(key) : undefined;
                const isNew = !!key && isNewPlaceholderKey(key);
                return (
                  <div
                    key={col}
                    className="flex min-h-[60px] items-center gap-2.5 border-b border-border px-1 last:border-0"
                  >
                    <span className="min-w-0 flex-1 truncate" title={name}>
                      {name}
                    </span>
                    <ArrowRight size={16} className="shrink-0 text-muted-foreground" />
                    <button
                      type="button"
                      aria-label={`${name} is ${match ? (isNew ? "added by name" : match.name) : "skipped"}. Change`}
                      onClick={() => {
                        setMatching(col);
                        matchSheet.show();
                      }}
                      className="flex h-[46px] w-[172px] shrink-0 items-center gap-2 rounded-full bg-card pl-2.5 pr-3.5 text-left focus-visible:outline-2 focus-visible:outline-link"
                    >
                      {match && <Face person={match.person} size={26} />}
                      <span className={match ? "min-w-0 flex-1 truncate" : "min-w-0 flex-1 pl-1.5 text-muted-foreground"}>
                        {match ? (isNew ? "New name" : match.name) : "Skip"}
                      </span>
                      <ChevronDown size={16} className="shrink-0 text-muted-foreground" />
                    </button>
                  </div>
                );
              })}
              {!Object.values(mapping).includes(userId) && (
                <Notice icon={UserRoundX} tone="warning" className="mt-3" title="Which one is you?">
                  If you’re in this file, pick yourself next to your name.
                </Notice>
              )}
              <p className="px-1 pt-3 text-sm text-muted-foreground">
                A new name can be split with straight away. Once they join, the admin of this tab can
                merge them with their account.
              </p>
              <p className="px-1 pt-2 text-sm text-muted-foreground">
                Expenses that include someone you skip can’t be imported. Each expense keeps its own
                currency.
              </p>
            </>
          ) : (
            <ol className="grid gap-4 px-1 pt-4">
              <Step n={1}>
                In Splitwise, open the group and export it as a spreadsheet.{" "}
                <a
                  href={HOW_TO_EXPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-link"
                >
                  How to export
                  <ExternalLink size={15} />
                </a>
              </Step>
              <Step n={2}>On a phone, save the CSV file to your files first.</Step>
              <Step n={3}>
                Choose it here. You see everything before it’s added to {tab.name}.
              </Step>
            </ol>
          )}
          {error && (
            <p role="alert" className="px-1 pt-4 text-danger-text">
              {error}
            </p>
          )}

          <Sheet sheet={matchSheet} title={`Who is ${matchingName}?`}>
            <div className="mt-2">
              {known.map((p) => (
                <OptionRow
                  key={p.key}
                  icon={<Face person={p.person} size={40} />}
                  title={p.name}
                  subtitle={p.person.placeholder ? "No account" : p.username && `@${p.username}`}
                  selected={mapping[matching] === p.key}
                  onSelect={() => pick(p.key)}
                />
              ))}
              <OptionRow
                icon={<Face person={{ id: matching, name: matchingName, placeholder: true }} size={40} />}
                title={`Add as ${matchingName}`}
                subtitle="No account needed. Merge them later"
                selected={mapping[matching] === newPlaceholderKey(matching)}
                onSelect={() => pick(newPlaceholderKey(matching))}
              />
              <OptionRow
                icon={<IconBubble icon={UserRoundX} />}
                title={`Skip ${matchingName}`}
                subtitle={`Expenses with ${matchingName} won’t be imported`}
                selected={!mapping[matching]}
                onSelect={() => pick(null)}
              />
            </div>
          </Sheet>
          {file && (
            <ImportPreview
              sheet={previewSheet}
              view={view}
              rows={rows}
              people={lookup}
              mapping={mapping}
              refreshing={existing.isFetching}
              onPersonCreated={(column, person) => {
                setMapping((prev) => ({ ...prev, [column]: person.id }));
                setCreated((prev) => [...prev, person]);
              }}
            />
          )}
        </>
      )}
    </TabScreen>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-quiet font-semibold text-quiet-foreground">
        {n}
      </span>
      <p className="min-w-0 flex-1 pt-1">{children}</p>
    </li>
  );
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
