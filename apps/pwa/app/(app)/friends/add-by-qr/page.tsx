import { useEffect, useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import { invitePath } from "@/lib/invite-link";
import { Link, useNavigate, useSearchParams } from "@/lib/navigation";

/** Target of older friend QR codes. */
export function AddByQrPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const token = searchParams.get("token");
  const qr = searchParams.get("qr");
  // addByToken is not idempotent and the search params change as soon as we
  // navigate away, so this flow must run exactly once per mount.
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (!qr) {
      void navigate(
        token ? invitePath({ kind: "friend", token }) : "/friends/addFriend",
        { replace: true },
      );
      return;
    }
    void api.friends.addByToken(qr).then((result) => {
      if (!result.success) setError(result.error);
      else if (!result.friendTabId) setError("Couldn’t add this friend.");
      else void navigate(`/tabs/${result.friendTabId}`, { replace: true });
    });
  }, [token, qr, navigate]);

  return (
    <Screen className="grid place-content-center">
      {error ? (
        <EmptyState
          icon={Link2}
          title="That didn’t work"
          action={
            <Button asChild size="lg">
              <Link to="/tabs">Go to Home</Link>
            </Button>
          }
        >
          {error}
        </EmptyState>
      ) : (
        <Spinner />
      )}
    </Screen>
  );
}
