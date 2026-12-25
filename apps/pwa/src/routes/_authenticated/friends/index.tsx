import { createFileRoute, redirect } from "@tanstack/react-router";

/** Friends live on the Tabs page now. Friend-request notifications link here, and those wait on Activity. */
export const Route = createFileRoute("/_authenticated/friends/")({
  beforeLoad: () => {
    throw redirect({ href: "/activity?requests=1", replace: true });
  },
});
