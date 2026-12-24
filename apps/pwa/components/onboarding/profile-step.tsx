import { useEffect, useMemo, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { Banknote, Globe } from "lucide-react";
import { CurrencyPicker } from "@/components/currency-picker";
import { FlowError, FlowShell } from "@/components/onboarding/flow-shell";
import { NameField, profileSchema, UsernameField } from "@/components/profile-fields";
import { RowCard, SettingRow } from "@/components/rows";
import { useSheet } from "@/components/sheet";
import { TimeZonePicker, zoneCity } from "@/components/time-zones";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { api } from "@/lib/api-client";
import { detectLocale } from "@/lib/detect-locale";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { usernameCandidates } from "@/lib/suggest-username";
import { useUsernameCheck } from "@/lib/use-username-check";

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
  const currencySheet = useSheet("currency");
  const zoneSheet = useSheet("time-zone");
  // Follow the name until they type a username of their own.
  const [usernameTouched, setUsernameTouched] = useState(!!user.username);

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
      const username = await api.username.update(value.username.trim().toLowerCase());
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
  const state = useUsernameCheck(username, user.username);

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

  return (
    <FlowShell
      progress={0.4}
      title="What should people call you?"
      footer={
        <Button
          type="submit"
          form="profile-form"
          size="lg"
          disabled={submitting || state === "taken"}
        >
          {submitting ? "Saving…" : "Continue"}
        </Button>
      }
    >
      <UserAvatar userId={user.id} className="mx-auto mt-5 size-[92px] rounded-full" />
      <form
        id="profile-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
        className="grid gap-4 pt-3"
      >
        <form.Field name="name">
          {(field) => (
            <NameField
              value={field.state.value}
              onChange={field.handleChange}
              error={field.state.meta.errors[0] ? String(field.state.meta.errors[0]) : undefined}
              disabled={submitting}
            />
          )}
        </form.Field>
        <form.Field name="username">
          {(field) => (
            <UsernameField
              value={field.state.value}
              onChange={(value) => {
                setUsernameTouched(value !== "");
                field.handleChange(value);
              }}
              error={field.state.meta.errors[0] ? String(field.state.meta.errors[0]) : undefined}
              disabled={submitting}
              state={state}
            />
          )}
        </form.Field>
        <RowCard>
          <SettingRow
            icon={Banknote}
            label="Currency"
            value={currency}
            disabled={submitting}
            onClick={currencySheet.show}
          />
          <SettingRow
            icon={Globe}
            label="Time zone"
            value={zoneCity(timezone)}
            disabled={submitting}
            onClick={zoneSheet.show}
          />
        </RowCard>
        <FlowError>{submitError ? String(submitError) : null}</FlowError>
      </form>
      <CurrencyPicker
        sheet={currencySheet}
        value={currency}
        onChange={setCurrency}
        suggested={[detected.currency]}
        subtitle="For new tabs"
      />
      <TimeZonePicker
        sheet={zoneSheet}
        value={timezone}
        onChange={setTimezone}
        suggested={detected.timezone}
      />
    </FlowShell>
  );
}
