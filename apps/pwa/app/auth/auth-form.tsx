import { useEffect, useRef, useState } from "react";
import { useHoldUpdates } from "@/lib/update-guard";
import { useForm, useStore } from "@tanstack/react-form";
import { z } from "zod";
import { ClipboardPaste } from "lucide-react";
import {
  useGoBack,
  useNavigate,
  useSearchParams,
  safeInternalPath,
} from "@/lib/navigation";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { OFFLINE_MESSAGE } from "@/lib/network-error";
import { followOAuthRedirect, getSignedOAuthQuery } from "@/lib/oauth-flow";
import { openKeyboard, SERVER_MS, takeOverFocus } from "@/lib/open-keyboard";
import { getPendingInvite } from "@/lib/pending-invite";
import { needsProfileSetup } from "@/lib/profile";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { clearSignIn, readSignIn, saveSignIn } from "@/lib/sign-in-progress";
import { cn } from "@/lib/utils";
import { FlowError, FlowShell } from "@/components/onboarding/flow-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
      return "That code isn’t right. Check the latest email and try again.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one below.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong codes. Send a new one below.";
    default:
      return error.message ?? "Couldn’t check the code. Try again.";
  }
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
    resumed ? resumed.sentAt + RESEND_SECONDS * 1000 : 0,
  );
  const [now, setNow] = useState(() => Date.now());
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    trackEvent("onboarding_step_viewed", { step, entry });
  }, [step, entry]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [resendIn, now]);

  async function sendCode(to: string): Promise<string | null> {
    const { error } = await answered(() =>
      authClient.emailOtp.sendVerificationOtp({ email: to, type: "sign-in" }),
    );
    if (error) return error.message ?? "Couldn’t send the code. Try again.";
    const sentAt = Date.now();
    setNow(sentAt);
    setResendAt(sentAt + RESEND_SECONDS * 1000);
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
      const error = to === email && resendIn > 0 ? null : await sendCode(to);
      if (error) {
        emailForm.setErrorMap({ onSubmit: { form: error, fields: {} } });
        if (emailRef.current) takeOverFocus(emailRef.current);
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
          setResendAt(0);
        }
        otpForm.setErrorMap({
          onSubmit: { form: codeErrorMessage(error), fields: {} },
        });
        return;
      }
      clearSignIn();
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
      // New people type their name next.
      if (destination.startsWith("/onboarding") && needsProfileSetup(data?.user ?? null)) openKeyboard();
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
    document.getElementById("otp")?.focus();
    setResendError(null);
    otpForm.reset();
    setResending(true);
    setResendError(await sendCode(email));
    setResending(false);
    document.getElementById("otp")?.focus();
  }

  /** Takes typed, filled in and pasted text; six digits send themselves. */
  function enterCode(text: string) {
    const otp = text.replace(/\D/g, "").slice(0, 6);
    const complete = otp.length === 6 && otp !== otpForm.state.values.otp;
    otpForm.setFieldValue("otp", otp);
    if (complete) void otpForm.handleSubmit();
  }

  async function pasteCode() {
    setResendError(null);
    try {
      const text = await navigator.clipboard.readText();
      // The whole email may have been copied; its code stands on its own.
      const code = /(?<!\d)\d{6}(?!\d)/.exec(text)?.[0] ?? /(?<!\d)\d{3}[ -]\d{3}(?!\d)/.exec(text)?.[0];
      if (code) enterCode(code);
      else setResendError("There’s no 6-digit code to paste. Copy it from the email first.");
    } catch {
      document.getElementById("otp")?.focus();
    }
  }

  if (isPending || (session?.user && !oauthFlow)) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );
  }

  if (step === "code") {
    return (
      <FlowShell
        progress={0.25}
        onBack={() => setStep("email")}
        title="Check your email"
        intro={
          <>
            Enter the 6-digit code we sent to{" "}
            <span className="font-medium text-foreground">{email}</span>. It works for 5 minutes.
          </>
        }
        footer={
          <Button type="submit" form="code-form" size="lg" disabled={verifying}>
            {verifying ? "Checking…" : "Continue"}
          </Button>
        }
      >
        <form
          id="code-form"
          className="pt-6"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void otpForm.handleSubmit();
          }}
        >
          <otpForm.Field name="otp">
            {(field) => (
              <>
                <CodeInput
                  value={field.state.value}
                  onChange={enterCode}
                  readOnly={verifying}
                />
                <FlowError>
                  {field.state.meta.errors[0] ? String(field.state.meta.errors[0]) : null}
                </FlowError>
              </>
            )}
          </otpForm.Field>
          <FlowError>{(otpError ?? resendError) ? String(otpError ?? resendError) : null}</FlowError>
        </form>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pt-4">
          {typeof navigator.clipboard?.readText === "function" && (
            <Button
              variant="quiet"
              size="sm"
              disabled={verifying}
              onClick={() => void pasteCode()}
            >
              <ClipboardPaste />
              Paste code
            </Button>
          )}
          {resendIn > 0 ? (
            <span className="text-muted-foreground">New code in {resendIn} seconds</span>
          ) : (
            <Button
              variant="link"
              size="inline"
              disabled={resending}
              onClick={() => void handleResend()}
            >
              {resending ? "Sending…" : "Send a new code"}
            </Button>
          )}
        </div>
        <p className="pt-3 text-sm text-muted-foreground">Can’t find it? Look in spam.</p>
      </FlowShell>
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

/** Six boxes over one real field, so filling in and pasting keep working. */
function CodeInput({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange: (text: string) => void;
  readOnly: boolean;
}) {
  return (
    <div className="group relative">
      <div aria-hidden className="flex gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={cn(
              "grid h-[62px] min-w-0 flex-1 place-items-center rounded-2xl border font-display text-[28px] font-semibold",
              value[i] ? "border-transparent bg-card" : "border-field-border",
              i === Math.min(value.length, 5) && "group-focus-within:border-link",
            )}
          >
            {value[i]}
          </span>
        ))}
      </div>
      <input
        id="otp"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="6-digit code"
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        // Invisible, but it takes the taps, the keyboard and the pasted text.
        className="absolute inset-0 size-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
      />
    </div>
  );
}
