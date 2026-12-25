import type { ReactNode } from "react";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { BackButton, Screen, ScreenHeader, SCREEN_PADDING } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { TabView } from "./use-tab";

type LoadedTab = NonNullable<TabView["tab"]>;

/** A page under a tab: header, then its content once the tab is there. */
export function TabScreen({
  view,
  title,
  subtitle,
  backHref,
  close,
  right,
  footer,
  className,
  children,
}: {
  view: TabView;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Where Back goes when the app was opened on this page. */
  backHref: string;
  close?: boolean;
  right?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: (tab: LoadedTab) => ReactNode;
}) {
  const { tab, query } = view;
  return (
    <Screen
      className={cn(SCREEN_PADDING, className)}
      header={
        <ScreenHeader
          left={<BackButton href={backHref} close={close} />}
          title={title}
          subtitle={subtitle}
          right={tab && right}
        />
      }
      footer={tab && footer}
    >
      {tab ? (
        children(tab)
      ) : query.isError ? (
        <QueryErrorCard title="We couldn’t load this tab" onRetry={() => void query.refetch()} />
      ) : query.isSuccess ? (
        <TabNotFound />
      ) : (
        <FormSkeleton />
      )}
    </Screen>
  );
}

export function TabNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="We can’t find this tab"
      action={
        <Button asChild size="lg">
          <Link to="/tabs">Go to Tabs</Link>
        </Button>
      }
    >
      It may be gone, or you’re not in it any more.
    </EmptyState>
  );
}
