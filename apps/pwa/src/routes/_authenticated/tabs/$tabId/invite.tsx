import { createFileRoute } from "@tanstack/react-router";
import { prefetchTabMeta } from "@/src/lib/route-loaders";
import { TabInvitePage } from "@/app/(app)/tabs/[tabId]/invite/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/invite")({
  loader: ({ context, params }) =>
    prefetchTabMeta(context.queryClient, params.tabId),
  component: TabInvitePage,
});
