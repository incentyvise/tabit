import { useEffect, useState } from "react";
import { useCanPromptInstall, useJustInstalled } from "@/lib/install-prompt";
import { getPlatform, platformLabel } from "@/lib/platform";
import { getPushStatus } from "@/lib/push";

export type DeviceStep = "install" | "notifications";

/**
 * Remembered per device, and separately for browser and installed app: on
 * iPhone, notifications only become possible once the app is installed.
 */
function seenKey(): string {
  return `tabit:deviceSetupSeen:${platformLabel(getPlatform())}`;
}

export function hasSeenDeviceSetup(): boolean {
  try {
    return localStorage.getItem(seenKey()) === "1";
  } catch {
    return true; // can't remember the answer, so don't ask every time
  }
}

export function markDeviceSetupSeen(): void {
  try {
    localStorage.setItem(seenKey(), "1");
  } catch {
    // storage unavailable
  }
}

/** Whether notifications can still be turned on with a tap. */
export async function canEnablePush(): Promise<boolean> {
  return (await getPushStatus().catch(() => "unsupported")) === "off";
}

/**
 * Steps to show after signing in on this device. Computers only get the
 * notifications step; installing there is offered in the checklist.
 */
export async function getDeviceSteps(): Promise<DeviceStep[]> {
  const platform = getPlatform();
  const steps: DeviceStep[] = [];
  if (!platform.standalone && platform.os !== "desktop") steps.push("install");
  if (await canEnablePush()) steps.push("notifications");
  return steps;
}

/** What's left to set up on this device, live. Null while checking. */
export function useOpenDeviceSteps(): DeviceStep[] | null {
  const canPrompt = useCanPromptInstall();
  const justInstalled = useJustInstalled();
  const [pushOff, setPushOff] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void canEnablePush().then((off) => {
      if (!cancelled) setPushOff(off);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (pushOff === null) return null;
  const platform = getPlatform();
  const steps: DeviceStep[] = [];
  // Phones can always install by hand; computers only when the browser offers it.
  if (
    !platform.standalone &&
    !justInstalled &&
    (platform.os !== "desktop" || canPrompt)
  ) {
    steps.push("install");
  }
  if (pushOff) steps.push("notifications");
  return steps;
}
