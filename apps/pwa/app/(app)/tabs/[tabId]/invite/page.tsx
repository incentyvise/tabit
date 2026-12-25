import { InviteShare } from "@/components/invite-share";
import { SectionTitle } from "@/components/screen";
import { UserSearch } from "@/components/user-search";
import { api } from "@/lib/api-client";
import { useParams } from "@/lib/navigation";
import { TabScreen } from "../tab-screen";
import { useTab } from "../use-tab";

export function TabInvitePage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const view = useTab(tabId);
  return (
    <TabScreen view={view} title="Invite people" subtitle={view.title} backHref={`/tabs/${tabId}`}>
      {(tab) => (
        <div className="pt-2">
          <InviteShare
            kind="tab"
            tabId={tabId}
            tabName={tab.isDirect ? `Tab with ${view.title}` : tab.name}
          />
          <SectionTitle>Invite by username</SectionTitle>
          <UserSearch
            includeFriends
            excludeIds={tab.members.map((m) => m.userId)}
            buttonLabel="Invite"
            sentLabel="Invited"
            sentMessage="Invite sent. They join when they accept."
            onSend={(username) => api.tabInvites.sendRequest(tabId, username)}
          />
        </div>
      )}
    </TabScreen>
  );
}
