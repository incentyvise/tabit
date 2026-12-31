import type { ReactNode } from "react";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function FullScreen({ children }: { children: ReactNode }) {
  return <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">{children}</main>;
}

export function MessageCard({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <Card className="w-full max-w-md space-y-4 p-6">
      <Logo className="h-6" />
      <h1 className="font-display text-2xl font-semibold leading-tight">{title}</h1>
      <div className="break-words text-sm text-muted-foreground">{children}</div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </Card>
  );
}

export function NotFound() {
  return (
    <FullScreen>
      <MessageCard
        title="No such page"
        actions={
          <Button asChild>
            <Link to="/">Go to the overview</Link>
          </Button>
        }
      >
        The address is wrong, or the page has moved.
      </MessageCard>
    </FullScreen>
  );
}

export function PageError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex justify-center py-16">
      <MessageCard
        title="This page broke"
        actions={
          <Button
            onClick={() => {
              reset();
              void router.invalidate();
            }}
          >
            Try again
          </Button>
        }
      >
        {error.message}
      </MessageCard>
    </div>
  );
}
