import { createFileRoute } from "@tanstack/react-router";
import { prefetchTabMeta } from "@/src/lib/route-loaders";
import { TabImportPage } from "@/app/(app)/tabs/[tabId]/import/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/import")({
  loader: ({ context, params }) =>
    prefetchTabMeta(context.queryClient, params.tabId),
  component: TabImportPage,
});
