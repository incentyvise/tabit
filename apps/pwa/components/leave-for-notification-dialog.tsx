import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useNavigate } from "@/lib/navigation";
import { usePendingNavigation } from "@/src/lib/notification-navigation";

/** Shown when a notification is tapped while something is half finished. */
export function LeaveForNotificationDialog() {
  const href = usePendingNavigation((s) => s.href);
  const navigate = useNavigate();
  const close = () => usePendingNavigation.setState({ href: null });

  return (
    <AlertDialog open={href !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Open the notification?</AlertDialogTitle>
          <AlertDialogDescription>
            You haven't finished what you were doing here. Leaving this screen
            discards it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay here</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (href) void navigate(href);
            }}
          >
            Discard and open
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
