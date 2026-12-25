import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Banknote, Download, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CurrencyPicker } from "@/components/currency-picker";
import { FaceGroup } from "@/components/face";
import { RowCard, SettingRow } from "@/components/rows";
import { useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import { downloadExport } from "@/lib/data-export";
import { useParams } from "@/lib/navigation";
import { balancesQuery } from "@/lib/queries";
import { TabScreen } from "../tab-screen";
import { useTab } from "../use-tab";

export function TabManagePage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const view = useTab(tabId);
  const { currency, current, others } = view;
  const currencySheet = useSheet("currency");
  const [wanted, setWanted] = useState(currency);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function changeCurrency() {
    setSaving(true);
    const result = await api.tabs.update(tabId, { currency: wanted });
    setSaving(false);
    setAsking(false);
    if (result.success) toast.success(`This tab is now in ${wanted}`);
    else toast.error(result.error ?? "Couldn’t change the currency");
  }

  async function exportCsv() {
    setExporting(true);
    const error = await downloadExport(
      `/api/export/tabs/${encodeURIComponent(tabId)}`,
      "tabit-tab.csv",
    );
    setExporting(false);
    if (error) toast.error(error);
  }

  return (
    <TabScreen view={view} title="Manage tab" subtitle={view.title} backHref={`/tabs/${tabId}`}>
      {(tab) => (
        <>
          <div className="grid justify-items-center pb-3 pt-5">
            <FaceGroup people={others.map((p) => p.person)} name={view.title} size={88} />
          </div>
          {!tab.isDirect && <RenameTab key={tab.name} tabId={tabId} name={tab.name} />}
          <RowCard className="mt-4">
            <SettingRow
              icon={Users}
              label="Members"
              value={current.length}
              to={`/tabs/${tabId}/members`}
            />
            <SettingRow
              icon={Banknote}
              label="Currency"
              value={currency}
              onClick={currencySheet.show}
            />
            {!tab.isDirect && (
              <SettingRow
                icon={Upload}
                label="Import from Splitwise"
                to={`/tabs/${tabId}/import`}
              />
            )}
            <SettingRow
              icon={exporting ? <Spinner size="sm" className="mx-2" /> : Download}
              label="Download as a spreadsheet"
              description="Every expense and payment, as CSV"
              chevron={false}
              disabled={exporting}
              onClick={() => void exportCsv()}
            />
          </RowCard>
          {!tab.isDirect &&
            tab.members.some((m) => m.userId === view.userId && m.role === "owner") && (
              <RowCard className="mt-4">
                <ArchiveRow tabId={tabId} archived={!!tab.archivedAt} />
              </RowCard>
            )}
          <p className="px-1 pt-3 text-sm text-muted-foreground">
            Changing the {tab.isDirect ? "currency affects you both" : "name or currency affects everyone in this tab"}.
          </p>

          <CurrencyPicker
            sheet={currencySheet}
            title="Currency of this tab"
            subtitle={view.title}
            value={currency}
            onChange={(code) => {
              if (code === currency) return;
              setWanted(code);
              setAsking(true);
            }}
          />
          <ConfirmDialog
            open={asking}
            onOpenChange={setAsking}
            title={`Change this tab to ${wanted}?`}
            description={`Amounts aren’t converted: what was 10 ${currency} becomes 10 ${wanted}, for everyone in the tab.`}
            confirmLabel={`Change to ${wanted}`}
            destructive={false}
            pending={saving}
            onConfirm={() => void changeCurrency()}
          />
        </>
      )}
    </TabScreen>
  );
}

/** Only for an owner. The server checks both that and the balances again. */
function ArchiveRow({ tabId, archived }: { tabId: string; archived: boolean }) {
  const { data: balances } = useQuery(balancesQuery(tabId));
  const [saving, setSaving] = useState(false);
  const unsettled = !!balances?.some((b) => Math.abs(b.amount) >= 0.005);

  async function save() {
    setSaving(true);
    const result = await api.tabs.setArchived(tabId, !archived);
    setSaving(false);
    if (result.success) toast.success(archived ? "Tab is back in your list" : "Tab archived");
    else toast.error(result.error ?? `Couldn’t ${archived ? "unarchive" : "archive"} this tab`);
  }

  return (
    <SettingRow
      icon={saving ? <Spinner size="sm" className="mx-2" /> : archived ? ArchiveRestore : Archive}
      label={archived ? "Unarchive tab" : "Archive tab"}
      description={
        archived
          ? "Puts it back in everyone’s list"
          : unsettled
            ? "Everyone has to be settled up first"
            : "Puts it away for everyone. A new expense brings it back."
      }
      chevron={false}
      disabled={saving || (!archived && (!balances || unsettled))}
      onClick={() => void save()}
    />
  );
}

function RenameTab({ tabId, name: current }: { tabId: string; name: string }) {
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const next = name.trim();
    if (!next) {
      setError("Enter a name.");
      return;
    }
    setSaving(true);
    setError(null);
    const result = await api.tabs.update(tabId, { name: next });
    setSaving(false);
    if (result.success) toast.success("Tab renamed");
    else setError(result.error ?? "Couldn’t rename the tab");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Label htmlFor="tab-name">Tab name</Label>
      <Input
        id="tab-name"
        autoComplete="off"
        enterKeyHint="done"
        maxLength={100}
        value={name}
        aria-invalid={!!error}
        onChange={(e) => setName(e.target.value)}
      />
      {error && (
        <p role="alert" className="px-1 pt-1.5 text-sm text-danger-text">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="quiet"
        className="mt-3 w-full"
        disabled={saving || name.trim() === current}
      >
        {saving && <Spinner size="sm" />}
        Save name
      </Button>
    </form>
  );
}
