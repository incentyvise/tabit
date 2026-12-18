import { useEffect, useState } from "react";
import { useHoldUpdates } from "@/lib/update-guard";
import { useForm, useStore } from "@tanstack/react-form";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import {
  useGoBack,
  useNavigate,
  useSearchParams,
  safeInternalPath,
} from "@/lib/navigation";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { OFFLINE_MESSAGE } from "@/lib/network-error";
import { detectLocale } from "@/lib/detect-locale";
import { followOAuthRedirect, getSignedOAuthQuery } from "@/lib/oauth-flow";
import { getPendingInvite } from "@/lib/pending-invite";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { FlowHeading, FlowShell } from "@/components/onboarding/flow-shell";
import { SampleTab } from "@/components/onboarding/previews";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

const RESEND_SECONDS = 30;

const emailSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

const otpSchema = z.object({
  otp: z.string().length(6, "Enter the 6-digit code"),
});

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

/** One form for new and returning people: we don't know which until the code is in. */
/** The auth client throws when offline; turn that into an ordinary error. */
async function answered<T extends { data: unknown; error: unknown }>(
  request: () => Promise<T>,
): Promise<T | { data: null; error: { code?: string; message: string } }> {
  try {
    return await request();
  } catch {
    return { data: null, error: { message: OFFLINE_MESSAGE } };
  }
}

function codeErrorMessage(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case "INVALID_OTP":
      return "That code isn't right. Check the latest email and try again.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one below.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong codes. Send a new one below.";
    default:
      return error.message ?? "Couldn't check the code. Try again.";
  }
}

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
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  // They leave for their email app here and come back to type the code.
  useHoldUpdates(step === "code");
  const [resendIn, setResendIn] = useState(0);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    trackEvent("onboarding_step_viewed", { step, entry });
  }, [step, entry]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function sendCode(to: string): Promise<string | null> {
    const { error } = await answered(() =>
      authClient.emailOtp.sendVerificationOtp({ email: to, type: "sign-in" }),
    );
    if (error) return error.message ?? "Couldn't send the code. Try again.";
    setResendIn(RESEND_SECONDS);
    return null;
  }

  const emailForm = useForm({
    // Otherwise a failed attempt blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: { email: "" },
    validators: {
      onSubmit: ({ value }) => zodFieldErrors(emailSchema, value),
    },
    onSubmit: async ({ value }) => {
      const to = value.email.trim();
      // Going back and submitting the same address: the last code still works.
      const error = to === email && resendIn > 0 ? null : await sendCode(to);
      if (error) {
        emailForm.setErrorMap({ onSubmit: { form: error, fields: {} } });
        return;
      }
      trackEvent("onboarding_step_completed", { step: "email", entry });
      setEmail(to);
      setResendError(null);
      otpForm.reset();
      setStep("code");
    },
  });

  const otpForm = useForm({
    // Otherwise a failed attempt blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: { otp: "" },
    validators: {
      onSubmit: ({ value }) => zodFieldErrors(otpSchema, value),
    },
    onSubmit: async ({ value }) => {
      const { data, error } = await answered(() =>
        authClient.signIn.emailOtp({
          email,
          otp: value.otp,
          ...(oauthFlow ? {} : { callbackURL: destination }),
        }),
      );

      if (error) {
        // A used-up or expired code can't be retried, so let them ask for a
        // new one right away.
        if (
          error.code === "OTP_EXPIRED" ||
          error.code === "TOO_MANY_ATTEMPTS"
        ) {
          setResendIn(0);
        }
        otpForm.setErrorMap({
          onSubmit: { form: codeErrorMessage(error), fields: {} },
        });
        return;
      }
      trackEvent("onboarding_step_completed", { step: "code", entry });

      if (oauthFlow) {
        if (!followOAuthRedirect(data)) {
          otpForm.setErrorMap({
            onSubmit: {
              form: "Signed in, but the app connection expired. Go back to the app and try again.",
              fields: {},
            },
          });
        }
        return;
      }
      navigate(destination, { replace: true });
    },
  });

  const emailSending = useStore(emailForm.store, (s) => s.isSubmitting);
  const emailError = useStore(
    emailForm.store,
    (s) => formSubmitError(s.errorMap.onSubmit),
  );
  const verifying = useStore(otpForm.store, (s) => s.isSubmitting);
  const otpError = useStore(otpForm.store, (s) => formSubmitError(s.errorMap.onSubmit));

  useEffect(() => {
    if (oauthFlow) return;
    if (!isPending && session?.user) navigate(destination, { replace: true });
  }, [session, isPending, navigate, destination, oauthFlow]);

  async function handleResend() {
    setResendError(null);
    otpForm.reset();
    setResendError(await sendCode(email));
    document.getElementById("otp")?.focus();
  }

  if (isPending || (session?.user && !oauthFlow)) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const aside = <SampleTab currency={detectLocale().currency} />;

  if (step === "code") {
    return (
      <FlowShell
        aside={aside}
        progress={0.3}
        onBack={() => setStep("email")}
        footer={
          <Button
            type="submit"
            form="code-form"
            className="h-12 w-full text-base"
            disabled={verifying}
          >
            {verifying && <Loader2 className="animate-spin" />}
            {verifying ? "Checking..." : "Continue"}
          </Button>
        }
      >
        <FlowHeading title="Check your email">
          We sent a 6-digit code to{" "}
          <span className="text-foreground">{email}</span>. It works
          for 5 minutes.
        </FlowHeading>
        <form
          id="code-form"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void otpForm.handleSubmit();
          }}
          className="space-y-4"
        >
          <otpForm.Field name="otp">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor="otp">Code</Label>
                <Input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  value={field.state.value}
                  onChange={(e) => {
                    const otp = e.target.value.replace(/\D/g, "").slice(0, 6);
                    const complete =
                      otp.length === 6 && otp !== field.state.value;
                    field.handleChange(otp);
                    if (complete) void otpForm.handleSubmit();
                  }}
                  readOnly={verifying}
                  placeholder="000000"
                  className="h-14 text-center font-mono text-2xl! tracking-[0.4em] placeholder:text-muted-foreground/40"
                />
                {field.state.meta.errors[0] ? (
                  <p className="text-sm text-destructive">
                    {String(field.state.meta.errors[0])}
                  </p>
                ) : null}
              </div>
            )}
          </otpForm.Field>
          {(otpError ?? resendError) ? (
            <Alert variant="destructive">
              <AlertDescription>
                {String(otpError ?? resendError)}
              </AlertDescription>
            </Alert>
          ) : null}
        </form>
        <div className="mt-4 text-sm text-muted-foreground">
          No email? Check spam, or{" "}
          {resendIn > 0 ? (
            <span className="tabular-nums">resend in {resendIn}s</span>
          ) : (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => void handleResend()}
            >
              send a new code
            </Button>
          )}
        </div>
      </FlowShell>
    );
  }

  return (
    <FlowShell
      aside={aside}
      progress={0.15}
      onBack={oauthFlow ? undefined : () => goBack("/welcome")}
      footer={
        <Button
          type="submit"
          form="email-form"
          className="h-12 w-full text-base"
          disabled={emailSending}
        >
          {emailSending && <Loader2 className="animate-spin" />}
          {emailSending ? "Sending..." : "Continue with email"}
        </Button>
      }
    >
      <FlowHeading
        title={
          oauthFlow
            ? "Sign in to connect an app"
            : invite?.title
              ? invite.kind === "tab"
                ? `Enter your email to join ${invite.title}`
                : `Enter your email to add ${invite.title}`
              : "What's your email?"
        }
      >
        {oauthFlow
          ? "We'll send you a 6-digit code, then ask what the app can access."
          : "We'll send you a 6-digit code, no password needed. If you're new, this creates your account."}
      </FlowHeading>
      <form
        id="email-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void emailForm.handleSubmit();
        }}
        className="space-y-4"
      >
        <emailForm.Field name="email">
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoFocus
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                disabled={emailSending}
                placeholder="you@example.com"
                className="h-12"
              />
              {field.state.meta.errors[0] ? (
                <p className="text-sm text-destructive">
                  {String(field.state.meta.errors[0])}
                </p>
              ) : null}
            </div>
          )}
        </emailForm.Field>
        {emailError ? (
          <Alert variant="destructive">
            <AlertDescription>{String(emailError)}</AlertDescription>
          </Alert>
        ) : null}
      </form>
    </FlowShell>
  );
}
