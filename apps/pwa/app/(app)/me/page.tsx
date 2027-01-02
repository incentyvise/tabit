import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Bot,
  Download,
  Gift,
  Github,
  Globe,
  Heart,
  LogOut,
  Mic,
  Pencil,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { useNeedsPushResubscription } from "@/app/(app)/context/push-resubscription-context";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RowCard, SettingRow } from "@/components/rows";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar } from "@/components/user-avatar";
import { authClient } from "@/lib/auth-client";
import { Link, useNavigate, useSearchParams } from "@/lib/navigation";
import { usePushStatus } from "@/lib/push";
import { connectedAppsQuery } from "@/lib/queries";
import { signOutAndClear } from "@/lib/session-cache";
import { useBustCache } from "@/lib/use-bust-cache";
import { useWhatsNew } from "@/lib/whats-new";
import { useExportData } from "@/lib/use-export-data";
import { useDefaultCurrency } from "@/lib/use-default-currency";
import { isSpeechRecognitionSupported } from "@/lib/use-speech-recognition";
import {
  SPEECH_RECOGNITION_LANGUAGES,
  useSpeechRecognitionSettings,
} from "@/lib/use-speech-recognition-settings";
import { appConfig } from "@/src/config";
import { getUpdateStatus, type UpdateStatus } from "@/src/lib/sw-update";

type Question = "clear" | "logout";

export function MePage() {
  const { data: session } = authClient.useSession();
  const user = session?.user as
    | { id: string; name?: string | null; username?: string | null }
    | undefined;
  const currency = useDefaultCurrency();
  const { data: apps } = useQuery(connectedAppsQuery());
  const { settings } = useSpeechRecognitionSettings();
  const needsPush = useNeedsPushResubscription();
  const [push] = usePushStatus();
  const { unseen } = useWhatsNew();
  const bustCache = useBustCache();
  const [question, setQuestion] = useState<Question>("logout");
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState(false);
  const { exporting, exportData } = useExportData();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // From search: ask right away, once.
  const wanted = searchParams.get("ask");
  useEffect(() => {
    if (wanted !== "clear" && wanted !== "logout") return;
    void navigate("/me", { replace: true });
    ask(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  function ask(next: Question) {
    setQuestion(next);
    setAsking(true);
  }

  function answer() {
    setWorking(true);
    // Both end by loading the app again.
    void (question === "clear" ? bustCache() : signOutAndClear());
  }

  return (
    <Screen
      className="px-4 pb-6"
      header={
        <header className="relative shrink-0 rounded-[32px] bg-primary px-[18px] pb-5 pt-5 text-center">
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="absolute right-2.5 top-1 text-white [&_svg]:size-[22px]"
          >
            <Link to="/me/profile" aria-label="Edit profile">
              <Pencil />
            </Link>
          </Button>
          <UserAvatar
            userId={user?.id ?? ""}
            className="mx-auto size-[84px] rounded-full ring-4 ring-white/18"
          />
          <h1 className="mt-2.5 truncate font-display text-[26px] font-semibold leading-tight">
            {user?.name || "No name yet"}
          </h1>
          <p className="truncate text-primary-label">
            {user?.username ? `@${user.username}` : "No username yet"}
          </p>
          <Button asChild variant="white" className="mt-3.5 w-full">
            <Link to="/friends/addFriend?share=1">
              <QrCode />
              My friend code
            </Link>
          </Button>
        </header>
      }
    >
      <RowCard className="mt-3 first:mt-3">
        <SettingRow
          icon={Globe}
          label="Currency and time zone"
          value={currency}
          to="/me/region"
        />
        <SettingRow
          icon={Mic}
          label="Voice input"
          value={
            isSpeechRecognitionSupported()
              ? SPEECH_RECOGNITION_LANGUAGES.find((l) => l.value === settings.lang)?.label
              : "Keyboard mic"
          }
          to="/me/voice"
        />
        <SettingRow
          icon={Bell}
          label="Notifications"
          value={
            needsPush ? (
              <span className="font-semibold text-danger-text">Needs a fix</span>
            ) : push === "on" ? (
              "On"
            ) : push === "checking" ? null : (
              "Off"
            )
          }
          to="/me/notifications"
        />
        <SettingRow
          icon={Bot}
          label="Connected apps"
          value={apps?.length || null}
          to="/me/apps"
        />
      </RowCard>

      <RowCard>
        <SettingRow
          icon={Gift}
          label="What’s new"
          value={
            unseen && (
              <span className="block size-2.5 rounded-full bg-sunny">
                <span className="sr-only">Not seen yet</span>
              </span>
            )
          }
          to="/me/whats-new"
        />
        {appConfig.githubUrl && (
          <SettingRow
            icon={Github}
            label="Star Tab on GitHub"
            description="Tab is open source"
            href={appConfig.githubUrl}
          />
        )}
        {appConfig.donateUrl && (
          <SettingRow
            icon={Heart}
            label="Donate"
            description="Pays for hosting and keeps Tab free"
            href={appConfig.donateUrl}
          />
        )}
      </RowCard>

      <RowCard>
        <SettingRow
          icon={exporting ? <Spinner size="sm" className="mx-2" /> : Download}
          label="Download my data"
          description="Every tab, expense, payment and edit, with a spreadsheet per tab"
          chevron={false}
          disabled={exporting}
          onClick={() => void exportData()}
        />
        <SettingRow
          icon={RefreshCw}
          label="Clear saved data"
          description="If something looks out of date"
          chevron={false}
          onClick={() => ask("clear")}
        />
        <SettingRow
          icon={LogOut}
          label="Log out"
          chevron={false}
          onClick={() => ask("logout")}
        />
      </RowCard>

      <p className="pt-5 text-center text-sm text-muted-foreground">
        Built{" "}
        {new Date(__BUILD_TIME__).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        })}{" "}
        UTC
        <UpdateNote />
      </p>

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={question === "clear" ? "Clear saved data on this device?" : "Log out of Tab?"}
        description={
          question === "clear"
            ? "Voice settings and unsaved expenses are removed, then Tab reloads. Your tabs are safe."
            : "Notifications stop on this device, and unsaved expenses are removed."
        }
        confirmLabel={question === "clear" ? "Clear and reload" : "Log out"}
        pending={working}
        onConfirm={answer}
      />
    </Screen>
  );
}

/** Says when a newer build is waiting, so an update that got stuck can be seen. */
function UpdateNote() {
  const [status, setStatus] = useState<UpdateStatus>(null);
  useEffect(() => {
    const read = () => void getUpdateStatus().then(setStatus);
    read();
    const timer = window.setInterval(read, 2_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!status) return null;
  return (
    <span className="block">
      {status === "downloading" ? "Downloading a newer version" : "A newer version is ready"}
    </span>
  );
}
