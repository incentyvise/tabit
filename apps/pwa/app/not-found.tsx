import { useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Screen } from "@/components/screen";
import { Link } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { recoverFromStaleBuild } from "@/src/lib/sw-update";

export function NotFoundPage() {
  // An installed app serves its cached shell, so a link to a screen added in a
  // newer build lands here. Check for that build before declaring a 404.
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let cancelled = false;
    void recoverFromStaleBuild({ onlyIfNewer: true }).then((updating) => {
      if (!cancelled && !updating) setChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (checking) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );
  }

  return (
    <Screen className="grid place-content-center">
      <EmptyState
        icon={Compass}
        title="This page doesn’t exist"
        action={
          <Button asChild size="lg">
            <Link to="/">Go to Tab</Link>
          </Button>
        }
      >
        The link may be old or mistyped.
      </EmptyState>
    </Screen>
  );
}
