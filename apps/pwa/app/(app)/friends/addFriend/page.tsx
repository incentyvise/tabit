import { useEffect, useState } from "react";
import { useNavTitle } from "../../context/nav-title-context";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InviteShare } from "@/components/invite-share";
import { UserAvatar } from "@/components/user-avatar";

export function AddFriendPage() {
  const [username, setUsername] = useState("");
  const [searchResults, setSearchResults] = useState<
    { id: string; username: string | null; name: string | null }[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const setNavTitle = useNavTitle();

  useEffect(() => {
    setNavTitle?.({ title: "Add friend", backHref: "/friends" });
  }, [setNavTitle]);

  useEffect(() => {
    if (!username.trim() || username.trim().length < 3) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const result = await api.friends.search(username);
      setSearchResults(result.success ? result.users : []);
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [username]);

  async function handleSendRequest(targetUsername: string) {
    setLoading(true);
    setError(null);
    setSuccess(null);

    const result = await api.friends.sendRequest(targetUsername);

    if (result.success) {
      setSuccess("Friend request sent");
      setSearchResults((prev) =>
        prev.filter((u) => u.username !== targetUsername),
      );
    } else {
      setError(result.error ?? "Failed to send request");
    }
    setLoading(false);
  }

  return (
    <div className="p-4">
      <div className="mx-auto max-w-md space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Search by username</CardTitle>
            <CardDescription>
              Enter a username to send a friend request. They must approve
              first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="username"
              disabled={loading}
            />
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {success && (
              <Alert>
                <AlertDescription>{success}</AlertDescription>
              </Alert>
            )}
            {searching && (
              <p className="text-sm text-muted-foreground">Searching...</p>
            )}
            {searchResults.length > 0 && (
              <div className="space-y-2">
                {searchResults.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar userId={u.id} size="sm" />
                      <div className="flex flex-col">
                        <span className="font-medium">
                          {u.name ?? u.username ?? "Unknown"}
                        </span>
                        {u.username && (
                          <span className="text-sm text-muted-foreground">
                            @{u.username}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => handleSendRequest(u.username ?? "")}
                      disabled={loading}
                    >
                      Send request
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>QR code / Invite link</CardTitle>
            <CardDescription>
              Anyone who opens your link or scans the code can add you, no
              approval needed. New users sign up first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <InviteShare kind="friend" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
