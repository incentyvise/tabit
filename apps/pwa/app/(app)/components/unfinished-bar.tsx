import { useEffect } from "react";
import { Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dismissUnfinishedForm, offerKeptDraft, useUnfinishedForm } from "@/lib/form-drafts";
import { Link } from "@/lib/navigation";

/** On their way to finishing it, or busy with something that shouldn't be left. */
const HIDDEN_ON = ["/onboarding", "/expense/new", "/tabs/new", "/friends/addFriend"];

/** Offers an expense or payment that was left half-written. */
export function UnfinishedBar({ userId, pathname }: { userId: string; pathname: string }) {
  const form = useUnfinishedForm((s) => s.form);
  useEffect(() => offerKeptDraft(userId), [userId]);

  if (!form || HIDDEN_ON.includes(pathname) || form.href.split("?")[0] === pathname) return null;
  return (
    <div
      role="status"
      className="mb-1.5 flex min-h-12 shrink-0 items-center gap-2.5 bg-secondary pl-5 pr-1"
    >
      <Undo2 size={18} aria-hidden className="shrink-0 text-link" />
      <p className="flex min-w-0 flex-1 gap-1 text-[15px]">
        <span className="truncate font-medium">{form.label}</span>
        <span className="shrink-0 text-soft">not added yet</span>
      </p>
      <Button asChild variant="link" size="inline" className="font-semibold">
        <Link to={form.href}>Continue</Link>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label="Hide"
        onClick={dismissUnfinishedForm}
      >
        <X />
      </Button>
    </div>
  );
}
