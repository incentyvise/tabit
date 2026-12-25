import { usernameSchema } from "models";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTypingField } from "@/lib/open-keyboard";
import type { UsernameState } from "@/lib/use-username-check";
import { cn } from "@/lib/utils";

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(64, "Use at most 64 characters."),
  username: z.string().trim().pipe(usernameSchema),
});

type FieldProps = {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
};

export function NameField({ value, onChange, error, disabled }: FieldProps) {
  const inputRef = useTypingField();
  return (
    <div>
      <Label htmlFor="name">Name</Label>
      <Input
        ref={inputRef}
        id="name"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Priya Kapoor"
        autoComplete="name"
        autoCapitalize="words"
        enterKeyHint="next"
        maxLength={64}
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={error ? "name-error" : undefined}
      />
      {error && (
        <p id="name-error" role="alert" className="px-1 pt-1.5 text-sm text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}

export function UsernameField({
  value,
  onChange,
  error,
  disabled,
  state,
}: FieldProps & { state: UsernameState }) {
  const [help, tone] = error
    ? [error, "text-danger-text"]
    : state === "taken"
      ? [`${value} is taken. Try another.`, "text-danger-text"]
      : state === "available"
        ? [`${value} is available`, "text-positive-text"]
        : state === "checking"
          ? ["Checking…", "text-muted-foreground"]
          : ["5 to 12 letters, numbers or underscores", "text-muted-foreground"];
  return (
    <div>
      <Label htmlFor="username">Username</Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">
          @
        </span>
        <Input
          id="username"
          value={value}
          onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[\s@]/g, ""))}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={12}
          disabled={disabled}
          aria-invalid={!!error || state === "taken"}
          aria-describedby="username-help"
          className="pl-9"
        />
      </div>
      <p id="username-help" aria-live="polite" className={cn("px-1 pt-1.5 text-sm", tone)}>
        {help}
      </p>
    </div>
  );
}
