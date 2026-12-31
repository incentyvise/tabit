import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { displayName, tabTitle } from "@/lib/format";
import { ActiveFilter } from "@/components/filters";

/** Names the person or tab a list was opened for, and lets go of it. */
export function ScopeFilters({
  userId,
  tabId,
  onChange,
}: {
  userId?: string;
  tabId?: string;
  onChange: (patch: { userId?: undefined; tabId?: undefined }) => void;
}) {
  const user = useQuery({ ...orpc.users.get.queryOptions({ input: { userId: userId ?? "" } }), enabled: !!userId });
  const tab = useQuery({ ...orpc.tabs.get.queryOptions({ input: { tabId: tabId ?? "" } }), enabled: !!tabId });
  return (
    <>
      {userId && (
        <ActiveFilter onRemove={() => onChange({ userId: undefined })}>
          {user.data ? displayName(user.data.user) : "One user"}
        </ActiveFilter>
      )}
      {tabId && (
        <ActiveFilter onRemove={() => onChange({ tabId: undefined })}>
          {tab.data
            ? tabTitle({ ...tab.data.tab, memberNames: tab.data.members.map((m) => displayName(m)).join(" and ") })
            : "One tab"}
        </ActiveFilter>
      )}
    </>
  );
}
