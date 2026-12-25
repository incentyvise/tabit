import { useEffect } from "react";
import { FlowPoster } from "@/components/onboarding/flow-shell";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { Link, useNavigate } from "@/lib/navigation";

const FACES = [
  { id: "maya", className: "left-0 top-[6%] w-[43%]" },
  { id: "jonas", className: "right-[5%] top-0 w-[32%]" },
  { id: "priya", className: "bottom-[8%] right-[12%] w-[37%]" },
  { id: "mei", className: "bottom-0 left-[19%] w-[27%]" },
];

/** First screen for someone who opens the app signed out. */
export function WelcomePage() {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();

  useEffect(() => {
    if (session?.user) navigate("/tabs", { replace: true });
  }, [session, navigate]);

  useEffect(() => {
    trackEvent("onboarding_step_viewed", { step: "welcome", entry: "organic" });
  }, []);

  return (
    <FlowPoster
      faces={
        <div
          aria-hidden
          className="relative mx-auto aspect-[1.15] w-full max-w-[min(340px,42vh)] [@media(max-height:480px)]:hidden"
        >
          {FACES.map((f) => (
            <UserAvatar
              key={f.id}
              userId={f.id}
              className={`absolute aspect-square h-auto rounded-full ring-4 ring-white/18 ${f.className}`}
            />
          ))}
        </div>
      }
      title="Split expenses, stay friends"
      footer={
        <>
          <Button asChild size="lg">
            <Link to="/signup">Get started</Link>
          </Button>
          <Button asChild size="lg" variant="quiet">
            <Link to="/login">I already have an account</Link>
          </Button>
        </>
      }
    >
      Add what you paid. Tab works out who owes whom.
    </FlowPoster>
  );
}
