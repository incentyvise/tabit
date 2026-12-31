import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { toast } from "sonner";
import { PicturePicker } from "@/components/picture-picker";
import { NameField, profileSchema, UsernameField } from "@/components/profile-fields";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { Link, useGoBack } from "@/lib/navigation";
import { useUsernameCheck } from "@/lib/use-username-check";

type ProfileUser = {
  id: string;
  email: string;
  name?: string | null;
  username?: string | null;
};

export function EditProfilePage() {
  const { data: session } = authClient.useSession();
  return session?.user ? <EditProfile user={session.user as ProfileUser} /> : null;
}

function EditProfile({ user }: { user: ProfileUser }) {
  const { refetch } = authClient.useSession();
  const goBack = useGoBack();
  // The session may refresh while typing; what was there at the start counts.
  const [saved] = useState({ name: user.name ?? "", username: user.username ?? "" });

  const form = useForm({
    // Otherwise a failed save blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    defaultValues: saved,
    validators: {
      // An older username may not follow today's rules; keeping it is fine.
      onSubmit: ({ value }) =>
        value.username === saved.username
          ? zodFieldErrors(profileSchema.pick({ name: true }), value)
          : zodFieldErrors(profileSchema, value),
    },
    onSubmit: async ({ value }) => {
      const fail = (message: string) =>
        form.setErrorMap({ onSubmit: { form: message, fields: {} } });
      const username = value.username.trim().toLowerCase();
      const name = value.name.trim();
      // Username first: it's the one that can be refused.
      if (username !== saved.username.toLowerCase()) {
        const result = await api.username.update(username);
        if (!result.success) return fail(result.error ?? "Couldn’t save your username");
      }
      if (name !== saved.name) {
        const result = await api.profile.update({ name });
        if (!result.success) return fail(result.error ?? "Couldn’t save your name");
      }
      await refetch();
      toast.success("Profile saved");
      goBack("/me");
    },
  });
  const username = useStore(form.store, (s) => s.values.username);
  const submitting = useStore(form.store, (s) => s.isSubmitting);
  const submitError = useStore(form.store, (s) => formSubmitError(s.errorMap.onSubmit));
  const state = useUsernameCheck(username, saved.username);

  return (
    <Screen
      className="px-4 pb-6"
      header={
        <ScreenHeader
          left={<BackButton href="/me" close />}
          title="Edit profile"
          right={
            <Button
              type="submit"
              form="profile-form"
              variant="link"
              size="inline"
              className="mr-2.5 text-[17px]"
              disabled={submitting || state === "taken"}
            >
              {submitting ? "Saving…" : "Save"}
            </Button>
          }
        />
      }
    >
      <form
        id="profile-form"
        noValidate
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <PicturePicker userId={user.id} className="mx-auto mt-3" />
        <form.Field name="name">
          {(field) => (
            <NameField
              value={field.state.value}
              onChange={field.handleChange}
              error={fieldError(field.state.meta.errors)}
              disabled={submitting}
            />
          )}
        </form.Field>
        <form.Field name="username">
          {(field) => (
            <UsernameField
              value={field.state.value}
              onChange={field.handleChange}
              error={fieldError(field.state.meta.errors)}
              disabled={submitting}
              state={state}
            />
          )}
        </form.Field>
        <div className="flex items-center gap-3 px-1">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-soft">Email</p>
            <p className="break-all pt-1">{user.email}</p>
            <p className="pt-1 text-sm text-muted-foreground">
              You sign in with it. Other people in your tabs don’t see it.
            </p>
          </div>
          <Button asChild variant="quiet" size="sm">
            <Link to="/me/email" aria-label="Change email">
              Change
            </Link>
          </Button>
        </div>
        {submitError && (
          <p role="alert" className="px-1 text-danger-text">
            {String(submitError)}
          </p>
        )}
      </form>
    </Screen>
  );
}

function fieldError(errors: unknown[]): string | undefined {
  return errors[0] ? String(errors[0]) : undefined;
}
