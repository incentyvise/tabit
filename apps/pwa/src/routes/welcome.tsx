import { createFileRoute } from "@tanstack/react-router";
import { WelcomePage } from "@/app/welcome/page";

export const Route = createFileRoute("/welcome")({
  component: () => (
    <main className="h-full">
      <WelcomePage />
    </main>
  ),
});
