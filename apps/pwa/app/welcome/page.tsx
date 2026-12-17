import { useEffect } from "react";
import { Link, useNavigate } from "@/lib/navigation";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { detectLocale } from "@/lib/detect-locale";
import { Button } from "@/components/ui/button";
import { FlowHeading, FlowShell } from "@/components/onboarding/flow-shell";
import { SampleTab } from "@/components/onboarding/previews";

/** First screen for someone who opens the app signed out. */
export function WelcomePage() {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const { currency } = detectLocale();

  useEffect(() => {
    if (session?.user) navigate("/tabs", { replace: true });
  }, [session, navigate]);

  useEffect(() => {
    trackEvent("onboarding_step_viewed", { step: "welcome", entry: "organic" });
  }, []);

  return (
    <FlowShell
      aside={<SampleTab currency={currency} />}
      footer={
        <>
          <Button asChild className="h-12 w-full text-base">
            <Link to="/signup">Get started</Link>
          </Button>
          <Button asChild variant="ghost" className="h-11 w-full">
            <Link to="/login">I already have an account</Link>
          </Button>
        </>
      }
    >
      {/* First, so short screens and large text cut off the sample, not this. */}
      <FlowHeading title="Split expenses, stay friends">
        Start a tab for a trip, your flat or a friend. Add what you paid, and
        Tab It works out who owes whom.
      </FlowHeading>
      <div className="flex flex-1 items-center md:hidden [@media(max-height:520px)]:hidden">
        <SampleTab currency={currency} />
      </div>
    </FlowShell>
  );
}
