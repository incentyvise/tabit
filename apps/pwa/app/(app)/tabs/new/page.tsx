import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { Banknote, ClipboardPaste } from "lucide-react";
import { createTabSchema } from "models";
import { toast } from "sonner";
import { Segmented } from "@/components/choice";
import { CurrencyPicker } from "@/components/currency-picker";
import { Face } from "@/components/face";
import { SettingRow } from "@/components/rows";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { useSheet } from "@/components/sheet";
import { UserSearch } from "@/components/user-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { acceptInvite } from "@/lib/accept-invite";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { formSubmitError, zodFieldErrors } from "@/lib/form-zod";
import { parseInviteLink } from "@/lib/invite-link";
import { invitePreviewQuery, isInviteOffline } from "@/lib/invite-preview";
import { Link, useNavigate, useSearchParams } from "@/lib/navigation";
import { openKeyboard, useTypingField } from "@/lib/open-keyboard";
import { useDefaultCurrency } from "@/lib/use-default-currency";

type Mode = "group" | "friend" | "link";

export function NewPage() {
  const [searchParams] = useSearchParams();
  const wanted = searchParams.get("mode");
  const [mode, setMode] = useState<Mode>(
    wanted === "friend" || wanted === "link" ? wanted : "group",
  );

  return (
    <Screen
      className="px-4 pb-6"
      header={
        <ScreenHeader left={<BackButton href="/tabs" close />} title="Start something new" />
      }
    >
      <Segmented
        label="What to start"
        className="mb-4 mt-2"
        value={mode}
        onChange={(next) => {
          if (next !== "link") openKeyboard();
          setMode(next);
        }}
        options={[
          { value: "group", label: "A group" },
          { value: "friend", label: "One friend" },
          { value: "link", label: "I have a link" },
        ]}
      />
      {/* Hidden, not removed: what's typed stays when looking at another one. */}
      <div hidden={mode !== "group"}>
        <NewTabForm shown={mode === "group"} />
      </div>
      {mode === "friend" && (
        <>
          <UserSearch
            buttonLabel="Send request"
            sentLabel="Requested"
            sentMessage="Request sent. They approve it first."
            onSend={(username) => api.friends.sendRequest(username)}
          />
          <Button asChild variant="quiet" size="lg" className="mt-3 w-full">
            <Link to="/friends/addFriend?share=1">Use a link or QR code instead</Link>
          </Button>
        </>
      )}
      <div hidden={mode !== "link"}>
        <PasteInvite />
      </div>
    </Screen>
  );
}

function NewTabForm({ shown }: { shown: boolean }) {
  const nameRef = useTypingField(shown);
  const navigate = useNavigate();
  const defaultCurrency = useDefaultCurrency();
  const currencySheet = useSheet("currency");

  const form = useForm({
    // Otherwise a failed save blocks trying again until a field changes.
    canSubmitWhenInvalid: true,
    // The session may arrive after the page; a currency picked here stays.
    defaultValues: { name: "", currency: "" },
    validators: {
      onSubmit: ({ value }) =>
        zodFieldErrors(createTabSchema, {
          ...value,
          currency: value.currency || defaultCurrency,
        }),
    },
    onSubmit: async ({ value }) => {
      const result = await api.tabs.create(
        value.name.trim(),
        value.currency || defaultCurrency,
      );
      if (!result.success || !result.tabId) {
        form.setErrorMap({
          onSubmit: {
            form: result.success ? "Couldn’t create the tab" : result.error,
            fields: {},
          },
        });
        return;
      }
      void navigate(`/tabs/${result.tabId}`, { replace: true });
    },
  });
  const isSubmitting = useStore(form.store, (s) => s.isSubmitting);
  const submitError = useStore(form.store, (s) => formSubmitError(s.errorMap.onSubmit));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.state.values.name.trim()) nameRef.current?.focus();
        void form.handleSubmit();
      }}
    >
      <form.Field name="name">
        {(field) => (
          <>
            <Label htmlFor="tab-name">Tab name</Label>
            <Input
              ref={nameRef}
              id="tab-name"
              placeholder="Ski trip"
              autoComplete="off"
              enterKeyHint="done"
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              disabled={isSubmitting}
              aria-invalid={field.state.meta.errors.length > 0}
            />
            {field.state.meta.errors[0] && (
              <p role="alert" className="px-1 pt-1.5 text-sm text-danger-text">
                {String(field.state.meta.errors[0])}
              </p>
            )}
          </>
        )}
      </form.Field>
      <form.Field name="currency">
        {(field) => (
          <>
            <SettingRow
              className="mt-2"
              icon={Banknote}
              label="Currency"
              value={field.state.value || defaultCurrency}
              onClick={currencySheet.show}
            />
            <CurrencyPicker
              sheet={currencySheet}
              value={field.state.value || defaultCurrency}
              suggested={[defaultCurrency]}
              onChange={field.handleChange}
            />
          </>
        )}
      </form.Field>
      {submitError && (
        <p role="alert" className="px-1 pt-2 text-danger-text">
          {submitError}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={isSubmitting}>
        {isSubmitting ? "Creating…" : "Create tab"}
      </Button>
    </form>
  );
}

/**
 * Invite links open in the browser, not in the installed iPhone app, so a link
 * can be pasted here and joined without leaving.
 */
function PasteInvite() {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const [text, setText] = useState("");
  const [joining, setJoining] = useState(false);
  const invite = parseInviteLink(text);
  const preview = useQuery(invitePreviewQuery(invite));
  const data = invite ? preview.data : undefined;
  const ownLink = invite?.kind === "friend" && data?.inviter.id === session?.user?.id;

  async function paste() {
    try {
      setText(await navigator.clipboard.readText());
    } catch {
      toast.error("Couldn’t read the clipboard. Hold the field and tap Paste.");
    }
  }

  async function join() {
    if (!invite) return;
    setJoining(true);
    const result = await acceptInvite(invite);
    setJoining(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    void navigate(`/tabs/${result.tabId}`, { replace: true });
  }

  return (
    <>
      <Label htmlFor="invite-link">Invite link</Label>
      <Input
        id="invite-link"
        placeholder="Paste it here"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {!invite && (
        <>
          {text.trim() && (
            <p role="alert" className="px-1 pt-1.5 text-sm text-negative-text">
              That isn’t a Tab invite link.
            </p>
          )}
          {typeof navigator.clipboard?.readText === "function" && (
            <Button size="lg" className="mt-4 w-full" onClick={() => void paste()}>
              <ClipboardPaste />
              Paste link
            </Button>
          )}
          <p className="px-1 pt-3 text-sm text-muted-foreground">
            Someone sent you a link? On iPhone, links open in Safari, so copy it
            and bring it here.
          </p>
        </>
      )}
      {invite && !data && !preview.error && (
        <div className="grid place-items-center py-10">
          <Spinner />
        </div>
      )}
      {invite && preview.error && (
        <div role="alert" className="mt-4 rounded-3xl bg-card p-5 text-center">
          <p className="font-semibold">
            {isInviteOffline(preview.error)
              ? "Couldn’t load this invite"
              : "This invite link doesn’t work any more"}
          </p>
          <p className="mt-1 text-soft">
            {isInviteOffline(preview.error)
              ? "Check your connection and try again."
              : "It expired or was reset. Ask for a new one."}
          </p>
          {isInviteOffline(preview.error) && (
            <Button variant="quiet" className="mt-4" onClick={() => void preview.refetch()}>
              Try again
            </Button>
          )}
        </div>
      )}
      {invite && data && (
        <div className="mt-4 rounded-3xl bg-card px-[18px] pb-3.5 pt-6 text-center">
          <Face person={{ id: data.inviter.id }} size={84} className="mx-auto" />
          <h2 className="mt-3.5 text-balance font-display text-[28px] font-semibold leading-tight">
            {ownLink
              ? "This is your own link"
              : invite.kind === "tab"
                ? `Join ${data.title}`
                : `Add ${data.title}`}
          </h2>
          <p className="mt-1.5 text-soft">
            {ownLink
              ? "Send it to a friend. When they open it, you’ll be connected."
              : invite.kind === "tab"
                ? `${data.inviter.name} invited you. ${data.memberCount} ${data.memberCount === 1 ? "person is" : "people are"} in it.`
                : `${data.inviter.name} wants to split expenses with you.`}
          </p>
          {!ownLink && (
            <Button size="lg" className="mt-4 w-full" disabled={joining} onClick={() => void join()}>
              {joining ? "Joining…" : invite.kind === "tab" ? "Join tab" : "Add friend"}
            </Button>
          )}
          <Button
            variant="ghost"
            className="mt-1 w-full"
            disabled={joining}
            onClick={() => setText("")}
          >
            {ownLink ? "Clear" : "Not now"}
          </Button>
        </div>
      )}
    </>
  );
}
