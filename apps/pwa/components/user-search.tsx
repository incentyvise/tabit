import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Face } from "@/components/face";
import { Row } from "@/components/rows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";

type FoundUser = { id: string; username: string | null; name: string | null };

/** Finds people by username and sends them a request. */
export function UserSearch({
  onSend,
  buttonLabel,
  sentLabel,
  sentMessage,
  includeFriends = false,
  excludeIds = [],
}: {
  onSend: (username: string) => Promise<{ success: boolean; error?: string }>;
  buttonLabel: string;
  sentLabel: string;
  sentMessage: string;
  includeFriends?: boolean;
  excludeIds?: string[];
}) {
  const [query, setQuery] = useState("");
  /** Results and the text they belong to. */
  const [found, setFound] = useState<{ q: string; users: FoundUser[]; error?: string } | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const q = query.trim().replace(/^@/, "");

  useEffect(() => {
    if (q.length < 3) return;
    let stale = false;
    const timer = window.setTimeout(async () => {
      const result = await api.friends.search(q, { includeFriends });
      if (stale) return;
      setFound(
        result.success
          ? { q, users: result.users }
          : { q, users: [], error: result.error },
      );
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [q, includeFriends]);

  async function send(user: FoundUser) {
    if (!user.username) return;
    setSending(user.id);
    const result = await onSend(user.username);
    setSending(null);
    if (!result.success) {
      toast.error(result.error ?? "Couldn’t send it");
      return;
    }
    setSent((prev) => new Set(prev).add(user.id));
    toast.success(sentMessage);
  }

  const shown = q.length >= 3 ? found : null;
  const users = shown?.users.filter((u) => !excludeIds.includes(u.id)) ?? [];

  return (
    <div>
      <Input
        type="search"
        aria-label="Search by username"
        placeholder="Username, at least 3 letters"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div aria-live="polite" className="mt-1.5">
        {users.map((u) => (
          <Row
            key={u.id}
            className="px-1"
            icon={<Face person={{ id: u.id }} size={46} />}
            title={u.name ?? u.username ?? "Unknown"}
            subtitle={u.username && `@${u.username}`}
            right={
              <Button
                size="sm"
                variant={sent.has(u.id) ? "quiet" : "default"}
                disabled={sending !== null || sent.has(u.id)}
                onClick={() => void send(u)}
              >
                {sent.has(u.id) && <Check />}
                {sent.has(u.id) ? sentLabel : buttonLabel}
              </Button>
            }
          />
        ))}
        {shown?.error ? (
          <p className="px-1 py-3 text-negative-text">{shown.error}</p>
        ) : shown && shown.q === q && users.length === 0 ? (
          <p className="px-1 py-3 text-muted-foreground">
            {shown.users.length > 0
              ? "They’re already here."
              : "Nobody found with that username."}
          </p>
        ) : q.length >= 3 && shown?.q !== q && users.length === 0 ? (
          <p className="px-1 py-3 text-muted-foreground">Searching…</p>
        ) : null}
      </div>
    </div>
  );
}
