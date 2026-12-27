import type { ReactNode } from "react";
import { ChevronRight, Gift, X } from "lucide-react";
import { faceUrl } from "design/face";
import { samplePhotoUrl } from "design/photo";
import { announcedChanges, CHANGELOG, type ChangelogDay } from "shared";
import { IconButton } from "@/components/screen";
import { Sheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { Link } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { formatChangelogDate, useWhatsNew } from "@/lib/whats-new";

/** Pictures for changes, by id. A change without one is only text. */
const ART: Record<string, { small: ReactNode; large: ReactNode }> = {
  "profile-pictures": {
    small: (
      <span className="flex shrink-0">
        <MyFace className="size-10" />
        <Photo className="-ml-6 size-10 ring-[3px] ring-sunny" />
      </span>
    ),
    large: (
      <span className="flex items-center gap-3.5 text-white">
        <MyFace className="size-[68px] ring-4 ring-white/18" />
        <ChevronRight size={18} />
        <Photo className="size-[68px] ring-4 ring-white/18" />
      </span>
    ),
  },
};

function MyFace({ className }: { className: string }) {
  const { data: session } = authClient.useSession();
  return (
    <img
      src={faceUrl(session?.user.id ?? "")}
      alt=""
      className={cn("rounded-full", className)}
    />
  );
}

function Photo({ className }: { className: string }) {
  return <img src={samplePhotoUrl} alt="" className={cn("rounded-full", className)} />;
}

/** Announces the newest feature until it's opened or closed, once per account. */
export function WhatsNewCard({
  onOpen,
  className,
}: {
  onOpen: () => void;
  className?: string;
}) {
  const { unseen, markSeen } = useWhatsNew();
  if (!unseen) return null;
  return (
    <section
      aria-label="What’s new"
      className={cn("flex items-center rounded-[22px] bg-sunny text-on-sunny", className)}
    >
      <button
        type="button"
        onClick={() => {
          onOpen();
          markSeen();
        }}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-[22px] py-3 pl-3.5 text-left focus-visible:outline-2 focus-visible:outline-link"
      >
        {ART[unseen.id]?.small ?? <Gift size={26} className="mx-1 shrink-0" aria-hidden />}
        <span className="min-w-0 leading-snug">
          <span className="block font-semibold">New: {unseen.announce}</span>
          <span className="block text-sm text-sunny-label">See what changed</span>
        </span>
      </button>
      <IconButton label="Hide" className="mr-1 text-on-sunny" onClick={markSeen}>
        <X />
      </IconButton>
    </section>
  );
}

/** The day of the newest announced change. */
export function WhatsNewSheet({ sheet }: { sheet: SheetControl }) {
  const latest = announcedChanges()[0];
  const day = CHANGELOG.find((d) => d.date === latest?.date);
  if (!day) return null;
  return (
    <Sheet sheet={sheet} title="What’s new">
      <ChangelogEntry day={day} />
      <Button asChild variant="link" className="mt-3 w-full">
        <Link to="/me/whats-new">See all changes</Link>
      </Button>
    </Sheet>
  );
}

export function ChangelogEntry({ day }: { day: ChangelogDay }) {
  return (
    <article>
      <p className="pb-2.5 pt-1 text-sm text-muted-foreground">
        <time dateTime={day.date}>{formatChangelogDate(day.date)}</time>
      </p>
      <div className="grid gap-[18px]">
        {day.changes.map((change) => (
          <section key={change.id}>
            {ART[change.id] && (
              <div className="mb-3.5 grid place-items-center rounded-[22px] bg-primary p-6">
                {ART[change.id]!.large}
              </div>
            )}
            <h2 className="font-display text-xl font-semibold leading-tight">{change.title}</h2>
            <p className="mt-1 text-soft">{change.text}</p>
            {change.action && (
              <Button asChild className="mt-3.5 w-full">
                <Link to={change.action.to}>{change.action.label}</Link>
              </Button>
            )}
          </section>
        ))}
        {day.fixes && (
          <section>
            <h2 className="font-semibold">{day.changes.length > 0 ? "Also fixed" : "Fixed"}</h2>
            <ul className="mt-1 list-disc space-y-1 pl-[18px] text-soft">
              {day.fixes.map((fix) => (
                <li key={fix}>{fix}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
