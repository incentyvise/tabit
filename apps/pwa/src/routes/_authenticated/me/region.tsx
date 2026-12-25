import { createFileRoute } from "@tanstack/react-router";
import { RegionPage } from "@/app/(app)/me/region/page";

export const Route = createFileRoute("/_authenticated/me/region")({
  component: RegionPage,
});
