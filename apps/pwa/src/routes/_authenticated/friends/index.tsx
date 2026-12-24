import { createFileRoute, redirect } from "@tanstack/react-router";

/** Friends live on Home now. Friend-request notifications still link here. */
export const Route = createFileRoute("/_authenticated/friends/")({
  beforeLoad: () => {
    throw redirect({ href: "/tabs?requests=1", replace: true });
  },
});
