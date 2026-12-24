import { InviteShare } from "@/components/invite-share";
import { BackButton, Screen, ScreenHeader, SectionTitle } from "@/components/screen";
import { UserSearch } from "@/components/user-search";
import { api } from "@/lib/api-client";

export function AddFriendPage() {
  return (
    <Screen
      className="px-4 pb-6"
      header={<ScreenHeader left={<BackButton href="/tabs" />} title="Add a friend" />}
    >
      <div className="pt-2">
        <UserSearch
          buttonLabel="Send request"
          sentLabel="Requested"
          sentMessage="Request sent. They approve it first."
          onSend={(username) => api.friends.sendRequest(username)}
        />
      </div>
      <SectionTitle>Or share your link</SectionTitle>
      <InviteShare kind="friend" />
      <p className="px-1 pt-3 text-sm text-muted-foreground">
        People who use your link or scan the code are added straight away.
      </p>
    </Screen>
  );
}
