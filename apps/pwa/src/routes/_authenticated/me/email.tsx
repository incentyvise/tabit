import { createFileRoute } from "@tanstack/react-router";
import { ChangeEmailPage } from "@/app/(app)/me/email/page";

export const Route = createFileRoute("/_authenticated/me/email")({
  component: ChangeEmailPage,
});
