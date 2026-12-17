import { FormApi } from "@tanstack/react-form";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { formSubmitError, zodFieldErrors } from "./form-zod";

const schema = z.object({
  email: z.string().email("Bad email"),
  hidden: z.string().min(1, "Hidden required"),
});

function setup(defaultValues: { email: string; hidden: string }) {
  const onSubmit = vi.fn();
  const form = new FormApi({
    defaultValues,
    validators: { onSubmit: ({ value }) => zodFieldErrors(schema, value) },
    onSubmit,
  });
  form.mount();
  form.getFieldInfo("email");
  form.setFieldMeta("email", (m) => ({ ...m }));
  return { form, onSubmit };
}

// Against the real library: these broke silently when it changed its error shape.
describe("form errors", () => {
  test("validation messages reach the field, not the form alert", async () => {
    const { form, onSubmit } = setup({ email: "nope", hidden: "x" });
    await form.handleSubmit();
    expect(form.getFieldMeta("email")?.errorMap.onSubmit).toBe("Bad email");
    expect(formSubmitError(form.state.errorMap.onSubmit)).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("an error on a key without a field still blocks submitting", async () => {
    const { form, onSubmit } = setup({ email: "a@b.co", hidden: "" });
    await form.handleSubmit();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("server errors are readable", () => {
    const { form } = setup({ email: "a@b.co", hidden: "x" });
    form.setErrorMap({ onSubmit: { form: "Taken", fields: {} } as never });
    expect(formSubmitError(form.state.errorMap.onSubmit)).toBe("Taken");
  });
});
