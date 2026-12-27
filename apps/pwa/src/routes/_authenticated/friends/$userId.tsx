import { createFileRoute } from "@tanstack/react-router";
import { prefetchPerson } from "@/src/lib/route-loaders";
import { FriendPage } from "@/app/(app)/friends/[userId]/page";

export const Route = createFileRoute("/_authenticated/friends/$userId")({
  loader: ({ context, params }) => prefetchPerson(context.queryClient, params.userId),
  // Fresh state ("Poked") per person.
  remountDeps: ({ params }) => params.userId,
  component: FriendPage,
});
