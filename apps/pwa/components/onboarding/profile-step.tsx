import { useEffect, useMemo, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { CircleCheck, CircleX, Loader2 } from "lucide-react";
import { getCurrency } from "shared";
import { usernameSchema } from "models";
import { z } from "zod";
import { api } from "@/lib/api-client";
import { detectLocale } from "@/lib/detect-locale";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { getSupportedIanaTimeZones } from "@/lib/iana-timezones";
import { usernameCandidates } from "@/lib/suggest-username";
import { FlowHeading, FlowShell } from "@/components/onboarding/flow-shell";
import { CurrencySelect } from "@/components/onboarding/currency-select";
import { ProfilePreview } from "@/components/onboarding/previews";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name")
    .max(64, "Name must be at most 64 characters"),
  username: z.string().trim().pipe(usernameSchema),
});

type Availability = "idle" | "checking" | "available" | "taken";

export function ProfileStep({
  user,
  onDone,
}: {
  user: { id: string; name?: string | null; username?: string | null };
  onDone: (currency: string) => Promise<void>;
}) {
  const detected = useMemo(() => detectLocale(), []);
  const [currency, setCurrency] = useState<string>(detected.currency);
  const [timezone, setTimezone] = useState(detected.timezone);
  const [editingRegion, setEditingRegion] = useState(false);
  const timezones = useMemo(() => {
    const zones = getSupportedIanaTimeZones();
    return zones.includes(detected.timezone)
      ? zones
      : [detected.timezone, ...zones];
  }, [detected.timezone]);

  // Follow the name until they type a username of their own.
  const [usernameTouched, setUsernameTouched] = useState(!!user.username);
  const [availability, setAvailability] = useState<Availability>("idle");

  const form = useForm({
    // Otherwise a failed attempt blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: { name: user.name ?? "", username: user.username ?? "" },
    validators: {
      onSubmit: ({ value }) => zodFieldErrors(profileSchema, value),
    },
    onSubmit: async ({ value }) => {
      const fail = (message: string) =>
        form.setErrorMap({ onSubmit: { form: message, fields: {} } });

      // Username first: it's the one that can be refused.
      const username = await api.username.update(
        value.username.trim().toLowerCase(),
      );
      if (!username.success) return fail(username.error);
      const profile = await api.profile.update({
        name: value.name.trim(),
        defaultCurrency: currency,
        timezone: timezone === "UTC" ? null : timezone,
      });
      if (!profile.success) return fail(profile.error);
      await onDone(currency);
    },
  });

  const name = useStore(form.store, (s) => s.values.name);
  const username = useStore(form.store, (s) => s.values.username);
  const submitting = useStore(form.store, (s) => s.isSubmitting);
  const submitError = useStore(form.store, (s) => formSubmitError(s.errorMap.onSubmit));

  useEffect(() => {
    if (usernameTouched) return;
    if (!name.trim()) {
      form.setFieldValue("username", "");
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      for (const candidate of usernameCandidates(name)) {
        const { available } = await api.username.check(candidate);
        if (cancelled) return;
        // null: couldn't check. Use it; saving reports a clash.
        if (available !== false) {
          form.setFieldValue("username", candidate);
          return;
        }
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, usernameTouched, form]);

  useEffect(() => {
    const value = username.trim();
    if (!usernameSchema.safeParse(value).success) {
      setAvailability("idle");
      return;
    }
    let cancelled = false;
    setAvailability("checking");
    const timer = setTimeout(async () => {
      const { available } = await api.username.check(value);
      if (cancelled) return;
      setAvailability(
        available === null ? "idle" : available ? "available" : "taken",
      );
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username]);

  const symbol = getCurrency(currency)?.symbol;

  return (
    <FlowShell
      progress={0.45}
      aside={
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">How friends see you</p>
          <ProfilePreview userId={user.id} name={name} username={username} />
        </div>
      }
      footer={
        <Button
          type="submit"
          form="profile-form"
          className="h-12 w-full text-base"
          disabled={submitting || availability === "taken"}
        >
          {submitting && <Loader2 className="animate-spin" />}
          {submitting ? "Saving..." : "Continue"}
        </Button>
      }
    >
      <FlowHeading title="Set up your profile">
        This is how friends find you and see you in a tab.
      </FlowHeading>
      <form
        id="profile-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
        className="space-y-5"
      >
        <form.Field name="name">
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder="Priya Kapoor"
                autoComplete="name"
                autoCapitalize="words"
                autoFocus
                maxLength={64}
                disabled={submitting}
                className="h-12"
              />
              {field.state.meta.errors[0] ? (
                <p className="text-sm text-destructive">
                  {String(field.state.meta.errors[0])}
                </p>
              ) : null}
            </div>
          )}
        </form.Field>
        <form.Field name="username">
          {(field) => (
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                  @
                </span>
                <Input
                  id="username"
                  value={field.state.value}
                  onChange={(e) => {
                    setUsernameTouched(e.target.value !== "");
                    field.handleChange(
                      e.target.value.toLowerCase().replace(/\s/g, ""),
                    );
                  }}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={12}
                  disabled={submitting}
                  aria-describedby="username-help"
                  className="h-12 pl-8 pr-10"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {availability === "checking" && (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  )}
                  {availability === "available" && (
                    <CircleCheck className="size-4 text-positive" />
                  )}
                  {availability === "taken" && (
                    <CircleX className="size-4 text-destructive" />
                  )}
                </span>
              </div>
              {field.state.meta.errors[0] ? (
                <p className="text-sm text-destructive">
                  {String(field.state.meta.errors[0])}
                </p>
              ) : (
                <p
                  id="username-help"
                  aria-live="polite"
                  className={
                    availability === "taken"
                      ? "text-sm text-destructive"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {availability === "taken"
                    ? "That username is taken. Try another."
                    : "5 to 12 letters, numbers or underscores"}
                </p>
              )}
            </div>
          )}
        </form.Field>

        {editingRegion ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="currency">Currency</Label>
              <CurrencySelect
                id="currency"
                value={currency}
                onChange={setCurrency}
                disabled={submitting}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="timezone">Timezone</Label>
              <Select
                value={timezone}
                onValueChange={setTimezone}
                disabled={submitting}
              >
                <SelectTrigger id="timezone" className="h-12">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {timezones.map((zone) => (
                    <SelectItem key={zone} value={zone}>
                      {zone.replace(/_/g, " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-2">
            <p className="min-w-0 truncate text-sm">
              {currency}
              {symbol && symbol !== currency ? ` (${symbol})` : ""}
              <span className="text-muted-foreground">
                {" "}
                · {timezone.replace(/_/g, " ")}
              </span>
            </p>
            <Button
              type="button"
              variant="ghost"
              className="-mr-2 h-11 text-primary"
              onClick={() => setEditingRegion(true)}
            >
              Change
            </Button>
          </div>
        )}
        {submitError ? (
          <Alert variant="destructive">
            <AlertDescription>{String(submitError)}</AlertDescription>
          </Alert>
        ) : null}
      </form>
    </FlowShell>
  );
}
