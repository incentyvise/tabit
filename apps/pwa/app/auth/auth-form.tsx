import { useEffect, useRef, useState } from "react";
import { useHoldUpdates } from "@/lib/update-guard";
import { useForm, useStore } from "@tanstack/react-form";
import {
  useGoBack,
  useNavigate,
  useSearchParams,
  safeInternalPath,
} from "@/lib/navigation";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import {
  answered,
  codeErrorMessage,
  emailSchema,
  isCodeUsedUp,
  RESEND_MS,
} from "@/lib/email-code";
import { followOAuthRedirect, getSignedOAuthQuery } from "@/lib/oauth-flow";
import { openKeyboard, SERVER_MS, takeOverFocus } from "@/lib/open-keyboard";
import { getPendingInvite } from "@/lib/pending-invite";
import { needsProfileSetup } from "@/lib/profile";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { clearSignIn, readSignIn, saveSignIn } from "@/lib/sign-in-progress";
import { CodeStep } from "@/components/onboarding/code-step";
import { FlowError, FlowShell } from "@/components/onboarding/flow-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

/**
 * Where to go once signed in. Invites finish themselves; everything else passes
 * through onboarding, which forwards straight on when there's nothing to set up.
 */
function destinationFor(callbackURL: string): string {
  if (callbackURL.startsWith("/invite") || callbackURL.startsWith("/onboarding")) {
    return callbackURL;
  }
  return `/onboarding?step=device&returnTo=${encodeURIComponent(callbackURL)}`;
}

const currentPage = () => window.location.pathname + window.location.search;

/** One form for new and returning people: we don't know which until the code is in. */
export function AuthForm() {
  const [searchParams] = useSearchParams();
  const callbackURL = safeInternalPath(searchParams.get("callbackURL"), "/tabs");
  const destination = destinationFor(callbackURL);
  // Signing in to connect an MCP client (Claude, ChatGPT…): the server resumes
  // the OAuth flow after sign-in and tells us where to go next.
  const oauthFlow = getSignedOAuthQuery() !== undefined;
  const invite = callbackURL.startsWith("/invite") ? getPendingInvite() : null;
  const entry = oauthFlow ? "oauth" : invite ? "invite" : "organic";

  const navigate = useNavigate();
  const goBack = useGoBack();
  const { data: session, isPending } = authClient.useSession();
  const [resumed] = useState(() => {
    const saved = readSignIn();
    // A code asked for on the way to one invite or app isn't for another.
    return saved?.page === currentPage() ? saved : null;
  });
  const [step, setStep] = useState<"email" | "code">(resumed ? "code" : "email");
  const [email, setEmail] = useState(resumed?.email ?? "");
  // They leave for their email app here and come back to type the code.
  useHoldUpdates(step === "code");
  /** When a new code may be asked for. A time, as timers stop in the background. */
  const [resendAt, setResendAt] = useState(
    resumed ? resumed.sentAt + RESEND_MS : 0,
  );

  useEffect(() => {
    trackEvent("onboarding_step_viewed", { step, entry });
  }, [step, entry]);

  async function sendCode(to: string): Promise<string | null> {
    const { error } = await answered(() =>
      authClient.emailOtp.sendVerificationOtp({ email: to, type: "sign-in" }),
    );
    if (error) return error.message ?? "Couldn’t send the code. Try again.";
    const sentAt = Date.now();
    setResendAt(sentAt + RESEND_MS);
    saveSignIn({ email: to, sentAt, page: currentPage() });
    return null;
  }

  const emailRef = useRef<HTMLInputElement>(null);
  const emailForm = useForm({
    // Otherwise a failed attempt blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: { email },
    validators: {
      onSubmit: ({ value }) => zodFieldErrors(emailSchema, value),
    },
    onSubmit: async ({ value }) => {
      const to = value.email.trim();
      // Going back and submitting the same address: the last code still works.
      const error = to === email && resendAt > Date.now() ? null : await sendCode(to);
      if (error) {
        emailForm.setErrorMap({ onSubmit: { form: error, fields: {} } });
        if (emailRef.current) takeOverFocus(emailRef.current);
        return;
      }
      trackEvent("onboarding_step_completed", { step: "email", entry });
      setEmail(to);
      setStep("code");
    },
  });

  /** Returns what went wrong, if anything. */
  async function checkCode(otp: string): Promise<string | null> {
    const { data, error } = await answered(() =>
      authClient.signIn.emailOtp({
        email,
        otp,
        ...(oauthFlow ? {} : { callbackURL: destination }),
      }),
    );

    if (error) {
      // Let them ask for a new one right away.
      if (isCodeUsedUp(error)) setResendAt(0);
      return codeErrorMessage(error);
    }
    clearSignIn();
    trackEvent("onboarding_step_completed", { step: "code", entry });

    if (oauthFlow) {
      return followOAuthRedirect(data)
        ? null
        : "Signed in, but the app connection expired. Go back to the app and try again.";
    }
    // New people type their name next.
    if (destination.startsWith("/onboarding") && needsProfileSetup(data?.user ?? null)) openKeyboard();
    navigate(destination, { replace: true });
    return null;
  }

  const emailSending = useStore(emailForm.store, (s) => s.isSubmitting);
  const emailError = useStore(
    emailForm.store,
    (s) => formSubmitError(s.errorMap.onSubmit),
  );

  useEffect(() => {
    if (oauthFlow) return;
    if (!isPending && session?.user) navigate(destination, { replace: true });
  }, [session, isPending, navigate, destination, oauthFlow]);

  if (isPending || (session?.user && !oauthFlow)) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );
  }

  if (step === "code") {
    return (
      <CodeStep
        progress={0.25}
        onBack={() => setStep("email")}
        title="Check your email"
        intro={
          <>
            Enter the 6-digit code we sent to{" "}
            <span className="font-medium text-foreground">{email}</span>. It works for 5 minutes.
          </>
        }
        onCode={checkCode}
        resendAt={resendAt}
        onResend={() => sendCode(email)}
      />
    );
  }

  return (
    <FlowShell
      progress={0.12}
      onBack={oauthFlow ? undefined : () => goBack("/welcome")}
      title={
        oauthFlow
          ? "Sign in to connect an app"
          : invite?.title
            ? invite.kind === "tab"
              ? `Enter your email to join ${invite.title}`
              : `Enter your email to add ${invite.title}`
            : "What’s your email?"
      }
      intro={
        oauthFlow
          ? "We’ll send you a code, then ask what the app can do."
          : "We’ll send you a code. No password, and it works for new accounts too."
      }
      footer={
        <Button type="submit" form="email-form" size="lg" disabled={emailSending}>
          {emailSending ? "Sending…" : "Continue with email"}
        </Button>
      }
    >
      <form
        id="email-form"
        noValidate
        className="pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          // The code is typed next, once it's sent.
          if (emailSchema.safeParse(emailForm.state.values).success) openKeyboard(SERVER_MS);
          else emailRef.current?.focus();
          void emailForm.handleSubmit();
        }}
      >
        <emailForm.Field name="email">
          {(field) => (
            <>
              <Input
                ref={emailRef}
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                enterKeyHint="go"
                autoFocus
                aria-label="Email"
                aria-invalid={!!field.state.meta.errors[0]}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                readOnly={emailSending}
                placeholder="you@example.com"
                className="h-[58px] text-[19px]"
              />
              <FlowError>
                {field.state.meta.errors[0] ? String(field.state.meta.errors[0]) : null}
              </FlowError>
            </>
          )}
        </emailForm.Field>
        <FlowError>{emailError ? String(emailError) : null}</FlowError>
      </form>
    </FlowShell>
  );
}
