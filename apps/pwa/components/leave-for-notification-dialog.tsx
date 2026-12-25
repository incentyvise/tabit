import { ConfirmDialog } from "@/components/confirm-dialog";
import { useNavigate } from "@/lib/navigation";
import { usePendingNavigation } from "@/src/lib/notification-navigation";

/** Shown when a notification is tapped while leaving would lose something. */
export function LeaveForNotificationDialog() {
  const href = usePendingNavigation((s) => s.href);
  const navigate = useNavigate();
  const close = () => usePendingNavigation.setState({ href: null });

  return (
    <ConfirmDialog
      open={href !== null}
      onOpenChange={(open) => !open && close()}
      title="Open the notification?"
      description="You haven’t finished here. What you changed on this screen is lost."
      confirmLabel="Open it"
      cancelLabel="Stay here"
      onConfirm={() => {
        close();
        if (href) void navigate(href);
      }}
    />
  );
}
