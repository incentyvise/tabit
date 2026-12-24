import { createFileRoute } from "@tanstack/react-router";
import { EditProfilePage } from "@/app/(app)/me/profile/page";

export const Route = createFileRoute("/_authenticated/me/profile")({
  component: EditProfilePage,
});
