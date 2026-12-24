import { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/lib/use-online-status";
import { realtimeManager, type ConnectionState } from "@/src/lib/realtime-manager";

/** Short drops (a server restart, a network switch) aren't worth a message. */
const RECONNECT_NOTICE_MS = 4000;

/** Line above the page while the device is offline or live updates are down. */
export function ConnectionBar({ state }: { state: ConnectionState }) {
  const online = useOnlineStatus();
  const [slow, setSlow] = useState(false);
  const reconnecting = online && state === "reconnecting";

  useEffect(() => {
    if (!reconnecting) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), RECONNECT_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [reconnecting]);

  if (!online) {
    return (
      <div
        role="status"
        className="mb-1.5 flex min-h-10 shrink-0 items-center justify-center gap-2 bg-negative-panel px-4 text-[15px] font-medium text-negative-label"
      >
        <WifiOff size={18} aria-hidden />
        You’re offline, showing saved data
      </div>
    );
  }
  if (!slow) return null;
  return (
    <div
      role="status"
      className="mb-1.5 flex min-h-10 shrink-0 items-center justify-center gap-2 bg-secondary px-4 text-[15px] font-medium text-[#c4ccf0]"
    >
      <RefreshCw size={18} aria-hidden />
      Reconnecting
      <button
        type="button"
        className="min-h-11 px-2 font-semibold text-link"
        onClick={() => realtimeManager.retryNow()}
      >
        Try now
      </button>
    </div>
  );
}
