import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, X } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  canEnablePush,
  hasSeenDeviceSetup,
  useOpenDeviceSteps,
} from "@/lib/device-setup";
import { buildChecklist } from "@/lib/onboarding-checklist";
import { getPlatform } from "@/lib/platform";
import { friendsQuery, preferencesQuery, tabsQuery } from "@/lib/queries";
import { Button } from "@/components/ui/button";

/**
 * Only accounts created through the new onboarding have an `onboarding`
 * preference, so nobody who already uses the app sees this.
 */
export function GettingStarted({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const { data: onboarding } = useQuery({
    ...preferencesQuery(),
    select: (p) => p.onboarding,
  });
  const { data: tabs } = useQuery(tabsQuery());
  const { data: friends } = useQuery(friendsQuery());
  const deviceSteps = useOpenDeviceSteps();

  // First launch of the installed app: on iPhone this is the first moment
  // notifications can be turned on at all.
  useEffect(() => {
    if (!onboarding || !getPlatform().standalone || hasSeenDeviceSetup()) return;
    let cancelled = false;
    void canEnablePush().then((can) => {
      if (can && !cancelled) {
        navigate("/onboarding?step=device&returnTo=/tabs", { replace: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onboarding, navigate]);

  const visible =
    !!onboarding && !onboarding.dismissedAt && !!tabs && !!friends && !!deviceSteps;
  const items = visible
    ? buildChecklist({
        userId,
        tabs,
        friends,
        deviceSteps,
        intent: onboarding.intent,
      })
    : [];
  const doneCount = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && doneCount === items.length;

  const dismissing = useRef(false);
  function dismiss() {
    if (!onboarding || dismissing.current) return;
    dismissing.current = true;
    void api.preferences
      .update({
        onboarding: { ...onboarding, dismissedAt: new Date().toISOString() },
      })
      .finally(() => {
        dismissing.current = false;
      });
  }

  useEffect(() => {
    if (allDone) dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDone]);

  if (!visible || allDone) return null;

  return (
    <section
      aria-labelledby="getting-started"
      className="rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="getting-started" className="text-base font-semibold">
            Getting started
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {doneCount} of {items.length} done
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2 -mt-2 size-11 text-muted-foreground"
          onClick={dismiss}
          aria-label="Hide getting started"
        >
          <X />
        </Button>
      </div>
      <ul className="mt-2">
        {items.map((item) => (
          <li key={item.id}>
            {item.done ? (
              <div className="flex min-h-11 items-center gap-3 text-sm text-muted-foreground">
                <Mark done />
                <span className="line-through">{item.label}</span>
                <span className="sr-only">(done)</span>
              </div>
            ) : (
              <a
                href={item.href}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) return;
                  e.preventDefault();
                  navigate(item.href);
                }}
                className="flex min-h-11 items-center gap-3 rounded-md text-sm font-medium transition-colors hover:text-primary"
              >
                <Mark />
                <span className="flex-1">{item.label}</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Mark({ done = false }: { done?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full border",
        done ? "border-positive bg-positive text-white" : "border-muted-foreground/60",
      )}
    >
      {done && <Check className="size-3" />}
    </span>
  );
}
