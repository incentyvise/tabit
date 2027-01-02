import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { repairPush } from "@/lib/push";
import { queryKeys } from "@/lib/queries";
import { useSetPushResubscriptionRequired } from "@/app/(app)/context/push-resubscription-context";
import {
  invalidateAfterReconnect,
  invalidateForNotification,
} from "@/src/lib/invalidate-notification";
import {
  realtimeManager,
  type ConnectionState,
  type RealtimePayload,
} from "@/src/lib/realtime-manager";

export function useNotifications(enabled: boolean): ConnectionState {
  const queryClient = useQueryClient();
  const setNeedsResubscription = useSetPushResubscriptionRequired();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("disconnected");

  const queryClientRef = useRef(queryClient);
  const setNeedsResubscriptionRef = useRef(setNeedsResubscription);
  queryClientRef.current = queryClient;
  setNeedsResubscriptionRef.current = setNeedsResubscription;

  useEffect(() => {
    if (!enabled) {
      realtimeManager.disconnect();
      setConnectionState("disconnected");
      return;
    }

    const unsubscribeNotification = realtimeManager.addNotificationListener(
      (payload: RealtimePayload) => {
        const qc = queryClientRef.current;
        const setResub = setNeedsResubscriptionRef.current;

        if (payload.type === "resync") {
          // Events were lost (e.g. the server's listener reconnected): refetch.
          invalidateAfterReconnect(qc);
          return;
        }
        if (payload.type === "picture_changed") {
          void qc.invalidateQueries({ queryKey: queryKeys.picture(payload.userId) });
          return;
        }
        if (payload.type === "push_resubscription_required") {
          repairPush(payload.endpoints).then(
            () => setResub?.(false),
            () => {
              setResub?.(true);
              toast("Push notifications need to be re-enabled", {
                description: "Your push subscription is no longer valid.",
                action: {
                  label: "Settings",
                  onClick: () => {
                    void routerRef.current.navigate({ href: "/me/notifications" });
                  },
                },
              });
            },
          );
          return;
        }

        invalidateForNotification(qc, payload);
      },
    );

    let previousState = realtimeManager.getState();
    const unsubscribeState = realtimeManager.addStateListener(
      (state: ConnectionState) => {
        if (state === "connected" && previousState === "reconnecting") {
          invalidateAfterReconnect(queryClientRef.current);
        } else if (state === "connected" && previousState === "connecting") {
          // Just opened: the saved pictures may have changed while the app was closed.
          void queryClientRef.current.invalidateQueries({ queryKey: queryKeys.pictures });
        }
        previousState = state;
        setConnectionState(state);
      },
    );

    realtimeManager.connect();

    return () => {
      unsubscribeNotification();
      unsubscribeState();
      realtimeManager.disconnect();
    };
  }, [enabled]);

  return connectionState;
}
