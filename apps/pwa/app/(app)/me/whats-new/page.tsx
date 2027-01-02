import { useEffect } from "react";
import { CHANGELOG } from "shared";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { ChangelogEntry } from "@/components/whats-new";
import { useWhatsNew } from "@/lib/whats-new";

/** Every change so far. Part of the app itself, so it also works offline. */
export function WhatsNewPage() {
  const { markSeen } = useWhatsNew();
  useEffect(markSeen, [markSeen]);

  return (
    <Screen
      className="px-5 pb-6"
      header={<ScreenHeader left={<BackButton href="/me" />} title="What’s new" />}
    >
      {CHANGELOG.map((day) => (
        <div
          key={day.date}
          className="mt-5 border-t border-border pt-4 first:mt-0 first:border-0 first:pt-0"
        >
          <ChangelogEntry day={day} />
        </div>
      ))}
    </Screen>
  );
}
