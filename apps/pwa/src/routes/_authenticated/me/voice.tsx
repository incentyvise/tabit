import { createFileRoute } from "@tanstack/react-router";
import { VoicePage } from "@/app/(app)/me/voice/page";

export const Route = createFileRoute("/_authenticated/me/voice")({
  component: VoicePage,
});
