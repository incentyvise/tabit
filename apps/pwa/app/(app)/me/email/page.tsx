import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { toast } from "sonner";
import { CodeStep } from "@/components/onboarding/code-step";
import { FlowError, FlowShell } from "@/components/onboarding/flow-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import {
  answered,
  codeErrorMessage,
  emailSchema,
  isCodeUsedUp,
  RESEND_MS,
} from "@/lib/email-code";
import { fieldError, formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { useGoBack } from "@/lib/navigation";
import { openKeyboard, SERVER_MS, takeOverFocus, useTypingField } from "@/lib/open-keyboard";
import { clearSignIn, readSignIn, saveSignIn } from "@/lib/sign-in-progress";
import { useHoldUpdates } from "@/lib/update-guard";

const PAGE = "/me/email";

export function ChangeEmailPage() {
  const { data: session } = authClient.useSession();
  return session?.user ? <ChangeEmail current={session.user.email} /> : null;
}

/** The new address, a code from the current one, then a code from the new one. */
function ChangeEmail({ current }: { current: string }) {
  const { refetch } = authClient.useSession();
  const goBack = useGoBack();
  const [resumed] = useState(() => {
    const saved = readSignIn();
    return saved?.page === PAGE && saved.step ? saved : null;
  });
  const [step, setStep] = useState<"email" | "current" | "new">(resumed?.step ?? "email");
  const [newEmail, setNewEmail] = useState(resumed?.email ?? "");
  /** When the current address may get another code. */
  const [resendAt, setResendAt] = useState(
    resumed?.step === "current" ? resumed.sentAt + RESEND_MS : 0,
  );
  // They leave for their email app here and come back to type the code.
  useHoldUpdates(step !== "email");

  async function sendCurrentCode(to: string): Promise<string | null> {
    const { error } = await answered(() =>
      authClient.emailOtp.sendVerificationOtp({ email: current, type: "email-verification" }),
    );
    if (error) return error.message ?? "Couldn’t send the code. Try again.";
    const sentAt = Date.now();
    setResendAt(sentAt + RESEND_MS);
    saveSignIn({ email: to, sentAt, page: PAGE, step: "current" });
    return null;
  }

  async function checkCurrentCode(otp: string): Promise<string | null> {
    const { error } = await answered(() =>
      authClient.emailOtp.requestEmailChange({ newEmail, otp }),
    );
    if (error) {
      if (isCodeUsedUp(error)) setResendAt(0);
      return codeErrorMessage(error);
    }
    // That code is used up, so starting again needs another.
    setResendAt(0);
    saveSignIn({ email: newEmail, sentAt: Date.now(), page: PAGE, step: "new" });
    openKeyboard();
    setStep("new");
    return null;
  }

  async function checkNewCode(otp: string): Promise<string | null> {
    const { error } = await answered(() => authClient.emailOtp.changeEmail({ newEmail, otp }));
    if (error) {
      return isCodeUsedUp(error)
        ? "That code doesn’t work any more. Start again below."
        : codeErrorMessage(error);
    }
    clearSignIn();
    await refetch();
    toast.success("Email changed");
    goBack("/me/profile");
    return null;
  }

  /** The new address only gets a code after the current one confirms, every time. */
  async function startAgain(): Promise<string | null> {
    const error = await sendCurrentCode(newEmail);
    if (!error) setStep("current");
    return error;
  }

  if (step === "current") {
    return (
      <CodeStep
        key="current"
        onBack={() => setStep("email")}
        title="Confirm it’s you"
        intro={
          <>
            Enter the 6-digit code we sent to your current email, <Address>{current}</Address>. It
            works for 5 minutes.
          </>
        }
        onCode={checkCurrentCode}
        resendAt={resendAt}
        onResend={() => sendCurrentCode(newEmail)}
      />
    );
  }

  if (step === "new") {
    return (
      <CodeStep
        key="new"
        onBack={() => setStep("email")}
        title="Check your new email"
        intro={
          <>
            Now enter the code we sent to <Address>{newEmail}</Address>. It works for 5 minutes.
          </>
        }
        onCode={checkNewCode}
        resendAt={0}
        onResend={startAgain}
        resendLabel="Start again"
        hint="Can’t find it? Look in spam, and check the address. We don’t send a code to an address that already has an account."
      />
    );
  }

  return (
    <NewEmailStep
      current={current}
      initial={newEmail}
      onBack={() => goBack("/me/profile")}
      onSubmit={async (to) => {
        // Going back to fix the new address: the last code still works.
        const error = resendAt > Date.now() ? null : await sendCurrentCode(to);
        if (error) return error;
        setNewEmail(to);
        setStep("current");
        return null;
      }}
    />
  );
}

function NewEmailStep({
  current,
  initial,
  onBack,
  onSubmit,
}: {
  current: string;
  initial: string;
  onBack: () => void;
  onSubmit: (email: string) => Promise<string | null>;
}) {
  const inputRef = useTypingField();
  const validate = (value: { email: string }) =>
    value.email.trim().toLowerCase() === current.toLowerCase()
      ? fieldError("email", "That’s already your email")
      : zodFieldErrors(emailSchema, value);
  const form = useForm({
    // Otherwise a failed attempt blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: { email: initial },
    validators: { onSubmit: ({ value }) => validate(value) },
    onSubmit: async ({ value }) => {
      const error = await onSubmit(value.email.trim().toLowerCase());
      if (!error) return;
      form.setErrorMap({ onSubmit: { form: error, fields: {} } });
      if (inputRef.current) takeOverFocus(inputRef.current);
    },
  });
  const sending = useStore(form.store, (s) => s.isSubmitting);
  const submitError = useStore(form.store, (s) => formSubmitError(s.errorMap.onSubmit));

  return (
    <FlowShell
      onBack={onBack}
      title="What’s your new email?"
      intro={
        <>
          You sign in with <Address>{current}</Address> now. We’ll send a code there first, then one
          to the new address.
        </>
      }
      footer={
        <Button type="submit" form="new-email-form" size="lg" disabled={sending}>
          {sending ? "Sending…" : "Continue"}
        </Button>
      }
    >
      <form
        id="new-email-form"
        noValidate
        className="pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          // The code is typed next, once it's sent.
          if (!validate(form.state.values)) openKeyboard(SERVER_MS);
          else inputRef.current?.focus();
          void form.handleSubmit();
        }}
      >
        <form.Field name="email">
          {(field) => (
            <>
              <Input
                ref={inputRef}
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                enterKeyHint="go"
                aria-label="New email"
                aria-invalid={!!field.state.meta.errors[0]}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                readOnly={sending}
                placeholder="you@example.com"
                className="h-[58px] text-[19px]"
              />
              <FlowError>
                {field.state.meta.errors[0] ? String(field.state.meta.errors[0]) : null}
              </FlowError>
            </>
          )}
        </form.Field>
        <FlowError>{submitError}</FlowError>
      </form>
    </FlowShell>
  );
}

function Address({ children }: { children: string }) {
  return <span className="font-medium text-foreground">{children}</span>;
}
