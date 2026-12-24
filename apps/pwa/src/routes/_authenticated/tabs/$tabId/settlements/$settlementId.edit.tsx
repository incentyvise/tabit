import { createFileRoute } from "@tanstack/react-router";
import { prefetchSettlement } from "@/src/lib/route-loaders";
import { EditPaymentPage } from "@/app/(app)/tabs/[tabId]/settlements/[settlementId]/edit/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/settlements/$settlementId/edit")({
  loader: ({ context, params }) => prefetchSettlement(context.queryClient, params.tabId, params.settlementId),
  component: EditPaymentPage,
});
