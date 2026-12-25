import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, Loader2, Mic } from "lucide-react";
import {
  AI_TEXT_MAX,
  type AiParsedExpense,
  type DraftQuestion,
  type ExpenseDraft,
} from "models";
import type { AddedExpense } from "@/app/(app)/tabs/[tabId]/create-expense";
import { Screen, ScreenFooter } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { readDraft, useFormDraft } from "@/lib/form-drafts";
import { cancelKeyboard, openKeyboard, SERVER_MS, takeOverFocus } from "@/lib/open-keyboard";
import { useHoldUpdates } from "@/lib/update-guard";
import { useOnlineStatus } from "@/lib/use-online-status";
import { useSpeechRecognition } from "@/lib/use-speech-recognition";
import { useSpeechRecognitionSettings } from "@/lib/use-speech-recognition-settings";
import { cn } from "@/lib/utils";
import { vibrate } from "@/lib/vibrate";
import { DraftReview, type CardStart } from "./draft-review";
import { Question } from "./question";

/** What was sent to be read: everything, or one expense with a correction. */
type Reading = { text: string; tabId?: string; replaces: number | null };

type Asked = {
  reading: Reading;
  question: DraftQuestion;
  parsed: AiParsedExpense[];
  answers: Record<string, string>;
};

/** Expenses in the user's own words. Each comes back as a card to check. */
export function WriteExpense({
  header,
  tabRow,
  tabId,
  draftKey,
  initialText,
  onText,
  onDone,
}: {
  header: ReactNode;
  tabRow: ReactNode;
  /** Where it goes when the text names no tab. */
  tabId: string | null;
  draftKey: string | null;
  /** Written earlier on this page; null brings back what was kept. */
  initialText: string | null;
  onText: (text: string) => void;
  /** With every saved expense; none when all were skipped. */
  onDone: (added: AddedExpense[]) => void;
}) {
  const online = useOnlineStatus();
  const [text, setText] = useState(
    () => initialText ?? ((draftKey && readDraft<string>(draftKey)) || ""),
  );
  useEffect(() => {
    onText(text);
  }, [onText, text]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [drafts, setDrafts] = useState<ExpenseDraft[] | null>(null);
  const [index, setIndex] = useState(0);
  /** Goes up with every correction, so the card starts from the new values. */
  const [revision, setRevision] = useState(0);
  /** What the card on screen has to start with, see `CardStart`. */
  const card = useRef<CardStart>({});
  const [added, setAdded] = useState<AddedExpense[]>([]);
  /** Going back drops an answer that is still on its way. */
  const latest = useRef(0);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const voiceBase = useRef(text);
  const openedWithText = useRef(text !== "");
  const { settings: voice } = useSpeechRecognitionSettings();
  const speech = useSpeechRecognition({
    onResult: (said) => setText([voiceBase.current, said.trim()].filter(Boolean).join(" ")),
    onError: setError,
    lang: voice.lang,
  });
  const { isSupported, isListening, start: startVoice } = speech;
  useEffect(() => {
    if (isSupported && voice.autoStart && !openedWithText.current) startVoice();
  }, [isSupported, voice.autoStart, startVoice]);

  useFormDraft(
    // Reading the text again after saving some of it would add those twice.
    drafts && drafts.length > 1 ? null : draftKey,
    text,
    text !== "" || isListening,
    {
      label: "Your expense",
      href: `/expense/new?mode=write${tabId ? `&tabId=${tabId}` : ""}`,
    },
  );

  // The card has a hold of its own, but a question can cover it.
  useHoldUpdates(asked !== null && asked.reading.replaces !== null);

  /** Without answers this is an AI call; with them it continues the last one. */
  async function read(
    reading: Reading,
    answered?: { parsed: AiParsedExpense[]; answers: Record<string, string> },
  ) {
    if (loading) return;
    // What is on screen is what gets read.
    speech.cancel();
    const id = ++latest.current;
    setLoading(true);
    setError(null);
    const response = await api.ai.draftExpense({
      text: reading.text.slice(0, AI_TEXT_MAX),
      tabId: reading.tabId,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...answered,
    });
    if (id !== latest.current) return;
    setLoading(false);
    if (!response.success) {
      if (textRef.current) takeOverFocus(textRef.current);
      else cancelKeyboard();
      setError(response.error);
      return;
    }
    vibrate(50);
    const { result } = response;
    // An open question is typed, and takes the keyboard itself.
    if (result.kind !== "question" || result.question.options.length > 0) cancelKeyboard();
    if (result.kind === "question") {
      setAsked({
        reading,
        question: result.question,
        parsed: result.parsed,
        answers: answered?.answers ?? {},
      });
      return;
    }
    setAsked(null);
    if (reading.replaces === null) {
      card.current = {};
      setDrafts(result.drafts);
      setIndex(0);
    } else {
      const at = reading.replaces;
      card.current = { repeat: card.current.edits ? card.current.edits.repeat : card.current.repeat };
      setDrafts((prev) => prev && [...prev.slice(0, at), ...result.drafts, ...prev.slice(at + 1)]);
      setRevision((r) => r + 1);
    }
  }

  function stopReading() {
    latest.current++;
    setLoading(false);
    setError(null);
    setAsked(null);
  }

  function next(all: AddedExpense[]) {
    stopReading();
    card.current = {};
    setAdded(all);
    if (index + 1 >= drafts!.length) onDone(all);
    else setIndex(index + 1);
  }

  if (asked) {
    return (
      <Question
        key={asked.question.key}
        text={asked.reading.text}
        question={asked.question}
        loading={loading}
        error={error}
        onBack={stopReading}
        onAnswer={(answer) =>
          void read(asked.reading, {
            parsed: asked.parsed,
            answers: { ...asked.answers, [asked.question.key]: answer },
          })
        }
      />
    );
  }

  const draft = drafts?.[index];
  if (draft) {
    return (
      <DraftReview
        key={`${index}:${revision}`}
        draft={draft}
        start={card.current}
        onEdit={(edits) => (card.current = { edits })}
        index={index}
        count={drafts!.length}
        correcting={loading}
        correctionError={error}
        onBack={
          added.length === 0
            ? () => {
                stopReading();
                setDrafts(null);
              }
            : undefined
        }
        onSkip={() => next(added)}
        onCorrect={(correction, draftTabId) =>
          void read({ text: correction, tabId: draftTabId, replaces: index })
        }
        onAdded={(one) => next([...added, one])}
      />
    );
  }

  const canRead = !!text.trim() && !loading && online;
  const submit = () => {
    if (!canRead) return;
    // Keep it for a question to type an answer to, but don't open it after talking.
    if (document.documentElement.hasAttribute("data-keyboard")) openKeyboard(SERVER_MS);
    void read({ text: text.trim(), tabId: tabId ?? undefined, replaces: null });
  };

  return (
    <Screen
      header={header}
      className="flex flex-col"
      footer={
        <ScreenFooter>
          {!online && (
            <p className="text-center text-sm text-negative-label">
              You’re offline. Your text is kept on this phone until you’re back.
            </p>
          )}
          <Button size="lg" disabled={!canRead} onClick={submit}>
            {loading ? (
              <>
                <Loader2 className="animate-spin" /> Reading…
              </>
            ) : (
              "Continue"
            )}
          </Button>
        </ScreenFooter>
      }
    >
      <div className="px-4">{tabRow}</div>
      <div className="flex min-h-32 flex-1 px-5 pt-3.5">
        <textarea
          ref={textRef}
          aria-label="Describe the expense"
          autoFocus
          maxLength={AI_TEXT_MAX}
          readOnly={loading}
          placeholder={
            isListening ? "Listening…" : "Dinner 86.40, Maya paid, all of us"
          }
          value={text}
          onChange={(e) => {
            // The next word heard would put back what was there before.
            speech.cancel();
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            // On a phone Enter is the only way to a new line.
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submit();
            }
          }}
          className="w-full flex-1 resize-none border-l-[3px] border-primary bg-transparent pl-3.5 text-xl leading-[1.4] placeholder:text-muted-foreground focus:outline-none read-only:opacity-60"
        />
      </div>
      {error && (
        <p role="alert" className="flex gap-2 px-5 pt-2 text-negative-label">
          <CircleAlert size={18} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}
      {isSupported ? (
        <button
          type="button"
          aria-pressed={isListening}
          onClick={() => {
            vibrate(50);
            setError(null);
            // Not when stopping: the last words still come in, on top of this.
            if (!isListening) voiceBase.current = text.trim();
            speech.toggle();
          }}
          className={cn(
            "mx-5 mt-2 flex min-h-12 items-center gap-2.5 self-start rounded-full px-4 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-link",
            isListening ? "bg-primary text-white" : "bg-quiet text-quiet-foreground",
          )}
        >
          <Mic size={20} className={cn(isListening && "animate-pulse")} />
          {isListening ? "Listening. Tap to stop" : "Say it instead"}
        </button>
      ) : (
        <p className="hidden items-center gap-2 px-5 pt-2 text-[15px] text-quiet-foreground pointer-coarse:flex">
          <Mic size={20} className="shrink-0 text-link" />
          Rather talk? Tap the mic on your keyboard.
        </p>
      )}
    </Screen>
  );
}
