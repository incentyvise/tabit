import { useState } from "react";
import { Bell } from "lucide-react";
import {
  PAYMENT_REMINDER_TONE_META,
  getPaymentReminderPushCopy,
  type PaymentReminderTone,
} from "models";
import { toast } from "sonner";
import { create } from "zustand";
import { chipClass } from "@/components/choice";
import { Sheet, useSheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";

/** The server takes one reminder per friend an hour. */
const REMINDER_COOLDOWN_MS = 60 * 60 * 1000;

/** Friend tabs reminded from this device in the last hour. */
const useReminded = create<Record<string, boolean>>(() => ({}));

function markReminded(friendTabId: string) {
  useReminded.setState({ [friendTabId]: true });
  setTimeout(() => useReminded.setState({ [friendTabId]: false }), REMINDER_COOLDOWN_MS);
}

type Reminder = {
  friendTabId: string;
  friendName: string;
  amountDisplay: string;
  /** The group it's about; none for the tab between the two. */
  group?: { id: string; name: string };
};

/** Opens the reminder; rests for an hour once it's sent. */
export function RemindButton({
  variant,
  ...reminder
}: Reminder & { variant: "panel" | "quiet" }) {
  const sheet = useSheet(`remind:${reminder.friendTabId}`);
  const reminded = useReminded((s) => s[reminder.friendTabId] ?? false);
  return (
    <>
      <Button variant={variant} disabled={reminded} onClick={sheet.show}>
        {reminded ? (
          "Reminded"
        ) : (
          <>
            <Bell /> Remind
          </>
        )}
      </Button>
      <RemindSheet sheet={sheet} {...reminder} />
    </>
  );
}

/** Pick how direct it sounds; shows the notification exactly as they'll get it. */
function RemindSheet({
  sheet,
  friendTabId,
  friendName,
  amountDisplay,
  group,
}: Reminder & { sheet: SheetControl }) {
  const { data: session } = authClient.useSession();
  const senderLabel = session?.user?.name?.trim() || "Your friend";
  const [tone, setTone] = useState<PaymentReminderTone>("gentle");
  const [sending, setSending] = useState(false);
  const { title, body } = getPaymentReminderPushCopy(
    tone,
    senderLabel,
    amountDisplay,
    group?.name,
  );

  async function send() {
    setSending(true);
    const result = await api.friends.sendPaymentReminder(friendTabId, tone, group?.id);
    setSending(false);
    if (result.success) {
      markReminded(friendTabId);
      toast.success("Reminder sent");
      sheet.close();
    } else {
      toast.error(result.error ?? "Couldn’t send the reminder");
    }
  }

  return (
    <Sheet sheet={sheet} title={`Remind ${friendName}`}>
      <p className="text-sm text-muted-foreground">
        {group
          ? `About the ${amountDisplay} they owe you in ${group.name}.`
          : `About the ${amountDisplay} between you two.`}
      </p>
      <div role="group" aria-label="Tone" className="my-4 grid grid-cols-3 gap-2">
        {PAYMENT_REMINDER_TONE_META.map((t) => (
          <button
            key={t.tone}
            type="button"
            aria-pressed={t.tone === tone}
            onClick={() => setTone(t.tone)}
            className={chipClass}
          >
            {t.label}
          </button>
        ))}
      </div>
      <NotificationPreview title={title} className="min-h-[104px]">
        {body}
      </NotificationPreview>
      <Button size="lg" className="mt-4 w-full" disabled={sending} onClick={() => void send()}>
        Send reminder
      </Button>
    </Sheet>
  );
}

function NotificationPreview({
  title,
  children,
  className,
}: {
  title: string;
  children: string;
  className?: string;
}) {
  return (
    <div
      aria-live="polite"
      className={`flex gap-3 whitespace-pre-line rounded-[22px] bg-[#2a2d34] p-3.5 text-[15px] leading-snug ${className ?? ""}`}
    >
      <img src="/icon-192x192.png" alt="" className="size-[42px] shrink-0 rounded-[11px]" />
      <div className="min-w-0 flex-1">
        <b className="block text-base font-semibold">{title}</b>
        {children}
      </div>
    </div>
  );
}
