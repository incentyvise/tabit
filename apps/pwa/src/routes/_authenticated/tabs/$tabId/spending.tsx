import { createFileRoute } from "@tanstack/react-router";
import { prefetchTabMeta } from "@/src/lib/route-loaders";
import { TabSpendingPage } from "@/app/(app)/tabs/[tabId]/spending/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/spending")({
  loader: ({ context, params }) => prefetchTabMeta(context.queryClient, params.tabId),
  component: TabSpendingPage,
});
