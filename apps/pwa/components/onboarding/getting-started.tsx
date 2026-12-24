import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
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
export function GettingStarted({
  userId,
  className,
}: {
  userId: string;
  className?: string;
}) {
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
      className={cn("rounded-3xl bg-card p-4", className)}
    >
      <div className="flex items-center gap-3">
        <h2 id="getting-started" className="flex-1 font-semibold">
          Getting started
        </h2>
        <span className="text-sm text-muted-foreground">
          {doneCount} of {items.length}
        </span>
        <Button
          variant="link"
          size="inline"
          className="-my-2 font-medium text-muted-foreground"
          onClick={dismiss}
          aria-label="Hide getting started"
        >
          Hide
        </Button>
      </div>
      <ul className="mt-1">
        {items.map((item) => (
          <li key={item.id}>
            {item.done ? (
              <div className="flex min-h-[45px] items-center gap-3 text-muted-foreground">
                <Mark done />
                {item.label}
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
                className="flex min-h-[45px] items-center gap-3 rounded-lg active:bg-white/6 focus-visible:outline-2 focus-visible:outline-link"
              >
                <Mark />
                <span className="flex-1">{item.label}</span>
                <ChevronRight size={18} className="text-muted-foreground" />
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
        "grid size-6 shrink-0 place-items-center rounded-full border-2",
        done ? "border-positive bg-positive text-white" : "border-[#4a4e57]",
      )}
    >
      {done && <Check size={14} />}
    </span>
  );
}
