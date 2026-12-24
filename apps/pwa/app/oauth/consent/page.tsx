import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, Check, CircleAlert, ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FlowError } from "@/components/onboarding/flow-shell";
import { Card, IconBubble, Notice } from "@/components/rows";
import { Screen, ScreenFooter, SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { authClient, getAuthBaseUrl } from "@/lib/auth-client";
import { getSignedOAuthQuery, submitOAuthConsent } from "@/lib/oauth-flow";
import { useHoldUpdates } from "@/lib/update-guard";
import { appConfig } from "@/src/config";
import { orpcClient } from "@/src/lib/orpc-client";

/**
 * OAuth consent for MCP clients (Claude, ChatGPT, Cursor…). Better Auth
 * redirects here from /oauth2/authorize with a signed query; the server
 * verifies it before we show which app is asking and what it can do.
 */
export function OAuthConsentPage() {
  const oauthQuery = getSignedOAuthQuery();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [submitting, setSubmitting] = useState<"allow" | "deny" | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  useHoldUpdates(submitting !== null);

  const context = useQuery({
    queryKey: ["oauth-consent", oauthQuery],
    queryFn: () => orpcClient.connectedApps.consentContext({ oauthQuery: oauthQuery! }),
    enabled: !!oauthQuery && !!session?.user,
    retry: false,
    gcTime: 0,
  });

  // Not signed in (cookie expired mid-flow): sign in, then come back here.
  useEffect(() => {
    if (!sessionPending && !session?.user && oauthQuery) {
      window.location.replace(`/login${window.location.search}`);
    }
  }, [sessionPending, session, oauthQuery]);

  async function decide(accept: boolean) {
    setSubmitting(accept ? "allow" : "deny");
    setSubmitError(null);
    try {
      const url = await submitOAuthConsent(accept, getAuthBaseUrl());
      window.location.href = url;
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setSubmitting(null);
    }
  }

  if (!oauthQuery || context.isError) {
    return (
      <Screen className="grid place-content-center">
        <EmptyState icon={CircleAlert} title="We can’t connect this app">
          {context.error?.message ??
            "This page is opened by apps connecting to Tab. Start again from the app, for example Claude."}
        </EmptyState>
      </Screen>
    );
  }

  if (sessionPending || !session?.user || context.isPending) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );
  }

  const { client, redirectHost, scopes } = context.data;
  const verified = !!client.verifiedAs;
  const visibleScopes = scopes.filter((s) => s.scope !== "openid");

  return (
    <Screen
      className="px-4 pb-6 md:flex-initial"
      footer={
        <ScreenFooter>
          <FlowError>{submitError}</FlowError>
          <div className="flex gap-2.5 *:flex-1">
            <Button
              size="lg"
              variant="quiet"
              disabled={!!submitting}
              onClick={() => void decide(false)}
            >
              {submitting === "deny" ? "Cancelling…" : "Cancel"}
            </Button>
            <Button size="lg" disabled={!!submitting} onClick={() => void decide(true)}>
              {submitting === "allow" ? "Connecting…" : "Allow"}
            </Button>
          </div>
        </ScreenFooter>
      }
    >
      <div className="px-1 pt-8 text-center">
        <div aria-hidden className="flex items-center justify-center -space-x-3">
          <img
            src={appConfig.icons.sm.src}
            alt=""
            className="size-[72px] rounded-[18px] ring-4 ring-background"
          />
          <IconBubble icon={Bot} size={72} className="ring-4 ring-background" />
        </div>
        <h1 className="text-balance pt-4 font-display text-[28px] font-semibold leading-tight wrap-anywhere">
          Connect {client.name} to Tab?
        </h1>
        <p className="pt-1.5 text-soft wrap-anywhere">Signed in as {session.user.email}</p>
      </div>

      <div className="pt-5">
        {verified ? (
          <Notice icon={ShieldCheck} title={`Verified app from ${client.host}`} />
        ) : (
          <Notice
            icon={ShieldAlert}
            tone="warning"
            title={`This app says it’s “${client.name}”${client.host ? ` from ${client.host}` : ""}`}
          >
            Only allow it if you just started this from an app you trust.
          </Notice>
        )}
      </div>

      <SectionTitle>It will be able to</SectionTitle>
      <Card className="grid gap-2.5">
        {visibleScopes.map((s) => (
          <p key={s.scope} className="flex gap-2.5">
            <Check size={18} className="mt-0.5 shrink-0 text-link" />
            {s.description}
          </p>
        ))}
      </Card>
      <div className="grid gap-2 px-1 pt-3.5 text-sm text-muted-foreground">
        <p>
          What it reads (names, balances, expenses) goes to that app and its AI provider. Changes it
          makes show as “via {client.name}” and notify the people involved.
        </p>
        <p>You can disconnect it any time: You, then Connected apps.</p>
        {redirectHost && <p>You’ll be sent back to {redirectHost}.</p>}
        {client.uri && (
          <a
            href={client.uri}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 break-all text-link"
          >
            {client.uri}
            <ExternalLink size={14} className="shrink-0" />
          </a>
        )}
      </div>
    </Screen>
  );
}
