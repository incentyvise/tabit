import { createFileRoute } from "@tanstack/react-router";
import { prefetchTabMeta } from "@/src/lib/route-loaders";
import { PersonWithoutAccountPage } from "@/app/(app)/tabs/[tabId]/people/[participantId]/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/people/$participantId")({
  loader: ({ context, params }) =>
    prefetchTabMeta(context.queryClient, params.tabId),
  component: PersonWithoutAccountPage,
});
