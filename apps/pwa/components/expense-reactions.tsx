import { lazy, Suspense, useState } from "react";
import type { EmojiStyle, Theme } from "emoji-picker-react";
import { SmilePlus } from "lucide-react";
import { toast } from "sonner";
import { Face } from "@/components/face";
import { Sheet, useSheet } from "@/components/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api-client";
import type { ExpenseReaction } from "@/lib/domain-types";
import { cn } from "@/lib/utils";

// ~300 KB: load only when the full picker is opened.
const EmojiPicker = lazy(() => import("emoji-picker-react"));

const QUICK = ["👍", "❤️", "😂", "😮", "🎉"];

function useReact(tabId: string, expenseId: string, mine: string | undefined) {
  const [pending, setPending] = useState<string | null>(null);
  async function react(emoji: string) {
    if (pending) return;
    setPending(emoji);
    const result =
      mine === emoji
        ? await api.expenses.removeReaction(tabId, expenseId)
        : await api.expenses.addReaction(tabId, expenseId, emoji);
    setPending(null);
    if (!result.success) toast.error(result.error ?? "Couldn’t save your reaction");
  }
  return { react, pending };
}

/** One tap reacts, another takes it back. The last button opens every emoji. */
export function ReactionBar({
  tabId,
  expenseId,
  reactions,
  currentUserId,
  className,
}: {
  tabId: string;
  expenseId: string;
  reactions: readonly ExpenseReaction[];
  currentUserId: string;
  className?: string;
}) {
  const picker = useSheet("emoji");
  const mine = reactions.find((r) => r.userIds.includes(currentUserId))?.emoji;
  const { react, pending } = useReact(tabId, expenseId, mine);
  const selected = pending ? (pending === mine ? undefined : pending) : mine;
  const shown = selected && !QUICK.includes(selected) ? [...QUICK.slice(0, 4), selected] : QUICK;
  const button =
    "grid h-[46px] w-[50px] place-items-center rounded-full bg-card text-xl text-soft transition-transform active:scale-90 focus-visible:outline-2 focus-visible:outline-link";

  return (
    <div className={className}>
      <div role="group" aria-label="React" className="flex justify-center gap-1.5">
        {shown.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-pressed={emoji === selected}
            aria-label={emoji === selected ? `Remove ${emoji}` : `React ${emoji}`}
            onClick={() => void react(emoji)}
            className={cn(
              button,
              "aria-pressed:bg-secondary aria-pressed:shadow-[inset_0_0_0_2px_#8c96f0]",
            )}
          >
            {emoji}
          </button>
        ))}
        <button
          type="button"
          aria-label="Another emoji"
          aria-haspopup="dialog"
          onClick={picker.show}
          className={button}
        >
          <SmilePlus size={20} />
        </button>
      </div>
      <Sheet sheet={picker} title="Pick a reaction" className="px-3 pb-0">
        <div className="emoji-picker-app-theme">
          <Suspense fallback={<Skeleton className="h-full w-full" />}>
            <EmojiPicker
              theme={"dark" as Theme}
              // Like the rest of the app. The default loads each emoji as an image from a CDN.
              emojiStyle={"native" as EmojiStyle}
              onEmojiClick={(data) => {
                picker.close();
                if (data.emoji !== mine) void react(data.emoji);
              }}
              previewConfig={{ showPreview: false }}
              autoFocusSearch={false}
              width="100%"
              height="100%"
            />
          </Suspense>
        </div>
      </Sheet>
    </div>
  );
}

/** Who reacted with what. */
export function ReactionPeople({
  reactions,
  nameOf,
}: {
  reactions: readonly ExpenseReaction[];
  nameOf: (userId: string) => string;
}) {
  return (
    <ul className="mt-3">
      {reactions.flatMap((r) =>
        r.userIds.map((id) => (
          <li key={id} className="flex min-h-[52px] items-center gap-3 px-1">
            <Face person={{ id }} size={36} />
            <span className="min-w-0 flex-1 truncate text-[17px]">{nameOf(id)}</span>
            <span className="text-2xl">{r.emoji}</span>
          </li>
        )),
      )}
    </ul>
  );
}
