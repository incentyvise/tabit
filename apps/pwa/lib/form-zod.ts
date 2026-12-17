import type { z } from "zod";

/*
 * Don't pass `field.handleBlur` to inputs. On blur the form drops its submit
 * error, so pressing a button below the error moves it away mid-click and the
 * click is lost. Nothing here validates on blur.
 */

/**
 * Form-level error for "some fields are invalid". It keeps the form from
 * submitting even when the offending key has no field on screen; the messages
 * themselves are shown by the fields.
 */
export const INVALID_FIELDS = { invalidFields: true } as const;

export type FormFieldErrors = {
  form: typeof INVALID_FIELDS | string;
  fields: Record<string, string>;
};

/** One field's message, for checks written by hand. */
export function fieldError(name: string, message: string): FormFieldErrors {
  return { form: INVALID_FIELDS, fields: { [name]: message } };
}

/** A message for something that has no field of its own; shown in the form alert. */
export function formError(message: string): FormFieldErrors {
  return { form: message, fields: {} };
}

/** Result for a TanStack Form validator: routes each message to its field. */
export function zodFieldErrors<T extends z.ZodType>(
  schema: T,
  value: unknown,
): FormFieldErrors | undefined {
  const result = schema.safeParse(value);
  if (result.success) return undefined;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !fields[key]) fields[key] = issue.message;
  }
  return Object.keys(fields).length > 0
    ? { form: INVALID_FIELDS, fields }
    : undefined;
}

/**
 * The message set with `form.setErrorMap({ onSubmit: { form: message, fields: {} } })`.
 * TanStack Form unwraps that object and stores just the message, although its
 * types still say `.form`.
 */
export function formSubmitError(onSubmit: unknown): string | null {
  return typeof onSubmit === "string" && onSubmit ? onSubmit : null;
}
