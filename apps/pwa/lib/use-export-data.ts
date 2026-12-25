import { useState } from "react";
import { toast } from "sonner";
import { downloadExport } from "@/lib/data-export";

/** Downloads everything in the account, and says how it went. */
export function useExportData() {
  const [exporting, setExporting] = useState(false);
  return {
    exporting,
    exportData: async () => {
      setExporting(true);
      const error = await downloadExport("/api/export", "tabit-export.zip");
      setExporting(false);
      if (error) toast.error(error);
      else toast.success("Your data is downloading");
    },
  };
}
