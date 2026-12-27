import { useEffect, useState } from "react";
import { CHANGELOG } from "shared";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { Spinner } from "@/components/ui/spinner";
import { ChangelogEntry } from "@/components/whats-new";
import { useSearchParams } from "@/lib/navigation";
import { useWhatsNew } from "@/lib/whats-new";
import { recoverFromStaleBuild } from "@/src/lib/sw-update";

/** Every change so far. Part of the app itself, so it also works offline. */
export function WhatsNewPage() {
  const [searchParams] = useSearchParams();
  const updating = useUpdateFor(searchParams.get("change"));

  return (
    <Screen
      className="px-5 pb-6"
      header={<ScreenHeader left={<BackButton href="/me" />} title="What’s new" />}
    >
      {updating ? (
        <div className="flex flex-col items-center gap-3 pt-24 text-muted-foreground">
          <Spinner />
          Getting the latest version
        </div>
      ) : (
        <Changes />
      )}
    </Screen>
  );
}

function Changes() {
  const { markSeen } = useWhatsNew();
  useEffect(markSeen, [markSeen]);

  return CHANGELOG.map((day) => (
    <div
      key={day.date}
      className="mt-5 border-t border-border pt-4 first:mt-0 first:border-0 first:pt-0"
    >
      <ChangelogEntry day={day} />
    </div>
  ));
}

/**
 * A notification about a new feature opens this page with the change it's
 * about. An installed app may still run a build from before it: get the new one
 * first, which reloads the page. Returns whether that is going on.
 */
function useUpdateFor(changeId: string | null): boolean {
  const missing =
    changeId !== null && !CHANGELOG.some((d) => d.changes.some((c) => c.id === changeId));
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    void recoverFromStaleBuild({ onlyIfNewer: true }).then((reloading) => {
      if (!cancelled && !reloading) setGaveUp(true);
    });
    return () => {
      cancelled = true;
    };
  }, [missing]);
  return missing && !gaveUp;
}
