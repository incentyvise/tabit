import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Logo } from "@/components/logo";
import { FullScreen } from "@/components/messages";
import { Button } from "@/components/ui/button";
import { sourceUrl } from "@/lib/config";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

const RESEND_SECONDS = 30;

function LoginPage() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    document.title = "Sign in · Tab Admin";
  }, []);
  useEffect(() => {
    if (!isPending && session?.user) void navigate({ to: "/", replace: true });
  }, [isPending, session, navigate]);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode() {
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError("Enter a full email address");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" });
    setBusy(false);
    if (err) {
      setError(err.message ?? "The code wasn’t sent. Try again.");
      return;
    }
    setEmail(address);
    setCode("");
    setWait(RESEND_SECONDS);
    setStep("code");
  }

  async function verify(otp: string) {
    if (busy) return;
    if (otp.length !== 6) {
      setError("The code has 6 digits");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.signIn.emailOtp({ email, otp });
    setBusy(false);
    if (err) {
      setCode("");
      setError(err.message ?? "That code is wrong or too old");
      return;
    }
    void navigate({ to: "/", replace: true });
  }

  if (isPending || session?.user) {
    return (
      <FullScreen>
        <Spinner />
      </FullScreen>
    );
  }

  return (
    <FullScreen>
      <Card className="w-full max-w-sm p-6">
        <Logo className="mb-6 h-7" />
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void (step === "email" ? sendCode() : verify(code));
          }}
        >
          <div>
            <h1 className="font-display text-2xl font-semibold leading-tight">
              {step === "email" ? "Sign in to the admin" : "Check your email"}
            </h1>
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {step === "email" ? "We’ll email you a code." : `We sent a 6-digit code to ${email}.`}
            </p>
          </div>
          {step === "email" ? (
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="code">Code</Label>
              <Input
                key="code"
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={(e) => {
                  const next = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(next);
                  if (next.length === 6) void verify(next);
                }}
                className="h-12 text-center font-display text-2xl tracking-[0.4em]"
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} {step === "email" ? "Email me a code" : "Sign in"}
          </Button>
          {step === "code" && (
            <div className="flex justify-between">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStep("email");
                  setError(null);
                }}
              >
                Change email
              </Button>
              <Button variant="ghost" size="sm" disabled={busy || wait > 0} onClick={() => void sendCode()}>
                {wait > 0 ? `Send again in ${wait}s` : "Send again"}
              </Button>
            </div>
          )}
        </form>
      </Card>
      <a
        href={sourceUrl}
        target="_blank"
        rel="noreferrer"
        className="text-[13px] text-muted-foreground hover:text-foreground hover:underline"
      >
        Tab is open source
      </a>
    </FullScreen>
  );
}
