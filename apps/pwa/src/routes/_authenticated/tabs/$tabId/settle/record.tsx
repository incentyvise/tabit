import { createFileRoute } from "@tanstack/react-router";
import { prefetchTab } from "@/src/lib/route-loaders";
import { RecordPaymentPage } from "@/app/(app)/tabs/[tabId]/settle/record/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/settle/record")({
  loader: ({ context, params }) => prefetchTab(context.queryClient, params.tabId),
  component: RecordPaymentPage,
});
