import { useEffect, useState, type ReactNode } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { ClipboardPaste } from "lucide-react";
import { z } from "zod";
import { FlowError, FlowShell } from "@/components/onboarding/flow-shell";
import { Button } from "@/components/ui/button";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { cn } from "@/lib/utils";

const otpSchema = z.object({
  otp: z.string().length(6, "Enter the 6-digit code"),
});

/** Asks for the 6-digit code from an email. */
export function CodeStep({
  title,
  intro,
  progress,
  onBack,
  onCode,
  resendAt,
  onResend,
  resendLabel = "Send a new code",
  hint = "Can’t find it? Look in spam.",
}: {
  title: ReactNode;
  intro: ReactNode;
  progress?: number;
  onBack: () => void;
  /** Checks the code and moves on. Returns what went wrong, if anything. */
  onCode: (otp: string) => Promise<string | null>;
  /** When a new code may be asked for. A time, as timers stop in the background. */
  resendAt: number;
  /** Returns what went wrong, if anything. */
  onResend: () => Promise<string | null>;
  resendLabel?: string;
  hint?: ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [resendIn, now]);

  const form = useForm({
    // Otherwise a failed attempt blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: { otp: "" },
    validators: {
      onSubmit: ({ value }) => zodFieldErrors(otpSchema, value),
    },
    onSubmit: async ({ value }) => {
      const error = await onCode(value.otp);
      if (error) form.setErrorMap({ onSubmit: { form: error, fields: {} } });
    },
  });
  const verifying = useStore(form.store, (s) => s.isSubmitting);
  const submitError = useStore(form.store, (s) => formSubmitError(s.errorMap.onSubmit));
  const error = submitError ?? resendError;

  async function handleResend() {
    document.getElementById("otp")?.focus();
    setResendError(null);
    form.reset();
    setResending(true);
    setResendError(await onResend());
    setNow(Date.now());
    setResending(false);
    document.getElementById("otp")?.focus();
  }

  /** Takes typed, filled in and pasted text; six digits send themselves. */
  function enterCode(text: string) {
    const otp = text.replace(/\D/g, "").slice(0, 6);
    const complete = otp.length === 6 && otp !== form.state.values.otp;
    form.setFieldValue("otp", otp);
    if (complete) void form.handleSubmit();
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

  return (
    <FlowShell
      progress={progress}
      onBack={onBack}
      title={title}
      intro={intro}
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
          void form.handleSubmit();
        }}
      >
        <form.Field name="otp">
          {(field) => (
            <>
              <CodeInput value={field.state.value} onChange={enterCode} readOnly={verifying} />
              <FlowError>
                {field.state.meta.errors[0] ? String(field.state.meta.errors[0]) : null}
              </FlowError>
            </>
          )}
        </form.Field>
        <FlowError>{error}</FlowError>
      </form>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pt-4">
        {typeof navigator.clipboard?.readText === "function" && (
          <Button variant="quiet" size="sm" disabled={verifying} onClick={() => void pasteCode()}>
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
            disabled={resending || verifying}
            onClick={() => void handleResend()}
          >
            {resending ? "Sending…" : resendLabel}
          </Button>
        )}
      </div>
      <p className="pt-3 text-sm text-muted-foreground">{hint}</p>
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
