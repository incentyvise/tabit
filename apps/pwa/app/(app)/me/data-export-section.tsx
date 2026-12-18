import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { appConfig } from "@/src/config";
import { downloadExport } from "@/lib/data-export";

export function DataExportSection() {
  const [loading, setLoading] = useState(false);

  async function handleExport() {
    setLoading(true);
    const error = await downloadExport("/export", "tabit-export.zip");
    setLoading(false);
    if (error) toast.error(error);
    else toast.success("Your data is downloading");
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-border bg-card/50 p-4">
        <h2 className="text-sm font-medium mb-1">Your data</h2>
        <p className="text-[11px] text-muted-foreground mb-4">
          Download everything in your account: every tab, expense, payment and
          edit, as a JSON file plus a spreadsheet for each tab. The spreadsheets
          use Splitwise&apos;s format, so you can import them anywhere.
          {appConfig.githubUrl && (
            <>
              {" "}
              <a
                href={appConfig.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                {appConfig.name} is open source
              </a>
              .
            </>
          )}
        </p>
        <Button
          variant="outline"
          onClick={handleExport}
          disabled={loading}
          className="gap-2 w-full"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {loading ? "Preparing download..." : "Download my data"}
        </Button>
      </div>
    </section>
  );
}
