import { useState } from "react";
import {
  PAYMENT_REMINDER_TONE_META,
  getPaymentReminderPushCopy,
  type PaymentReminderTone,
} from "models";
import { toast } from "sonner";
import { chipClass } from "@/components/choice";
import { Sheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";

/** Pick how direct it sounds; shows the notification exactly as they'll get it. */
export function RemindSheet({
  sheet,
  friendTabId,
  friendName,
  senderLabel,
  amountDisplay,
}: {
  sheet: SheetControl;
  friendTabId: string;
  friendName: string;
  senderLabel: string;
  amountDisplay: string;
}) {
  const [tone, setTone] = useState<PaymentReminderTone>("gentle");
  const [sending, setSending] = useState(false);
  const { title, body } = getPaymentReminderPushCopy(tone, senderLabel, amountDisplay);

  async function send() {
    setSending(true);
    const result = await api.friends.sendPaymentReminder(friendTabId, tone);
    setSending(false);
    if (result.success) {
      toast.success("Reminder sent");
      sheet.close();
    } else {
      toast.error(result.error ?? "Couldn’t send the reminder");
    }
  }

  return (
    <Sheet sheet={sheet} title={`Remind ${friendName}`}>
      <p className="text-sm text-muted-foreground">
        About the {amountDisplay} between you two.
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
      className={`flex gap-3 rounded-[22px] bg-[#2a2d34] p-3.5 text-[15px] leading-snug ${className ?? ""}`}
    >
      <img src="/icon-192x192.png" alt="" className="size-[42px] shrink-0 rounded-[11px]" />
      <div className="min-w-0 flex-1">
        <b className="block text-base font-semibold">{title}</b>
        {children}
      </div>
    </div>
  );
}
