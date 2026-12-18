import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { readDraft, useFormDraft } from "@/lib/form-drafts";
import { useSearchParams } from "@/lib/navigation";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import {
  CornerDownLeft,
  Loader2,
  Mic,
  MicOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useSpeechRecognition } from "@/lib/use-speech-recognition";
import { useSpeechRecognitionSettings } from "@/lib/use-speech-recognition-settings";
import { vibrate } from "@/lib/vibrate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AiQuestion } from "./ai-question";
import { AiDraftReview } from "./ai-draft-review";
import type { CreatedExpense } from "@/lib/expense-added";
import { AI_TEXT_MAX, type AiParsedExpense, type DraftQuestion, type ExpenseDraft } from "models";

/** Where the user is: typing, answering a question, or checking drafts. */
type Step =
  | { kind: "input" }
  | {
      kind: "question";
      question: DraftQuestion;
      parsed: AiParsedExpense[];
      answers: Record<string, string>;
    }
  | { kind: "review"; drafts: ExpenseDraft[] };

type LogExpenseAIProps = {
  /** After the last draft, with every expense saved (none if all were skipped). */
  onSuccess: (saved: CreatedExpense[]) => void;
  onCancel?: () => void;
  showCancelButton?: boolean;
};

export function LogExpenseAI({
  onSuccess,
  onCancel,
  showCancelButton = false,
}: LogExpenseAIProps) {
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id ?? "";

  const draftKey = currentUserId ? `ai-text:${currentUserId}` : null;
  const [aiInputText, setAiInputText] = useState(
    () => (draftKey && readDraft<string>(draftKey)) || "",
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "input" });
  const [searchParams] = useSearchParams();
  const tabId = searchParams.get("tabId") ?? undefined;
  const aiFormRef = useRef<HTMLFormElement>(null);
  const aiTextareaRef = useRef<HTMLTextAreaElement>(null);
  const voiceInputBaseRef = useRef(aiInputText);
  const openedWithText = useRef(aiInputText !== "");

  const { settings: voiceSettings } = useSpeechRecognitionSettings();

  const {
    isListening,
    isSupported,
    start: startVoice,
    toggle: toggleVoice,
  } = useSpeechRecognition({
    onResult: (transcript) => {
      const base = voiceInputBaseRef.current;
      setAiInputText(base ? `${base} ${transcript}`.trim() : transcript);
    },
    onError: (err) => setAiError(err),
    lang: voiceSettings.lang,
  });

  useEffect(() => {
    if (isSupported && voiceSettings.autoStart && !openedWithText.current) {
      voiceInputBaseRef.current = "";
      startVoice();
    }
  }, [isSupported, startVoice, voiceSettings.autoStart]);

  useFormDraft(
    // Reading the text again after saving some of it would add those twice.
    step.kind === "review" && step.drafts.length > 1 ? null : draftKey,
    aiInputText,
    aiInputText !== "" || isListening,
  );

  const handleToggleVoice = () => {
    if (!isSupported) {
      toast.error("Voice input is not supported in this browser");
      return;
    }
    vibrate(50);
    if (!isListening) {
      voiceInputBaseRef.current = aiInputText;
    }
    toggleVoice();
  };

  /** Without an answer this is an AI call; with one it only continues the last. */
  async function readText(answered?: {
    parsed: AiParsedExpense[];
    answers: Record<string, string>;
  }) {
    const text = aiInputText.trim();
    if (!text || aiLoading) return;
    if (isListening) toggleVoice();
    setAiLoading(true);
    setAiError(null);
    const response = await api.ai.draftExpense({
      text,
      tabId,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...answered,
    });
    setAiLoading(false);
    if (!response.success) {
      setAiError(response.error);
      return;
    }
    vibrate(50);
    const { result } = response;
    setStep(
      result.kind === "draft"
        ? { kind: "review", drafts: result.drafts }
        : {
            kind: "question",
            question: result.question,
            parsed: result.parsed,
            answers: answered?.answers ?? {},
          },
    );
  }

  /** Back to the text, which is still there. */
  function backToText() {
    setStep({ kind: "input" });
    setAiError(null);
  }

  function startOver() {
    backToText();
    setAiInputText("");
    voiceInputBaseRef.current = "";
    if (isSupported && voiceSettings.autoStart) startVoice();
  }

  if (step.kind === "review") {
    return (
      <AiDraftReview
        drafts={step.drafts}
        currentUserId={currentUserId}
        onBack={backToText}
        onAddAnother={startOver}
        onDone={onSuccess}
      />
    );
  }

  if (step.kind === "question") {
    return (
      <AiQuestion
        key={step.question.key}
        text={aiInputText.trim()}
        question={step.question}
        loading={aiLoading}
        error={aiError}
        onBack={backToText}
        onAnswer={(answer) =>
          void readText({
            parsed: step.parsed,
            answers: { ...step.answers, [step.question.key]: answer },
          })
        }
      />
    );
  }

  return (
    <form
      ref={aiFormRef}
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void readText();
      }}
    >
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          variant={isListening ? "destructive" : "outline"}
          className="h-28 w-28 shrink-0 touch-manipulation self-center rounded-full [&_svg]:h-10! [&_svg]:w-10!"
          onClick={handleToggleVoice}
          disabled={aiLoading || !isSupported}
          title={
            !isSupported
              ? "Voice input not supported"
              : isListening
                ? "Stop listening"
                : "Voice input"
          }
        >
          {isListening ? <MicOff /> : <Mic />}
        </Button>
        <div
          className={`rounded-lg transition-colors ${
            isListening
              ? "ring-2 ring-primary/50 ring-offset-2 ring-offset-background"
              : ""
          }`}
        >
          <textarea
            ref={aiTextareaRef}
            value={aiInputText}
            onChange={(e) => setAiInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (aiInputText.trim() && !aiLoading) {
                  aiFormRef.current?.requestSubmit();
                }
              }
            }}
            maxLength={AI_TEXT_MAX}
            aria-label="Describe the expense"
            placeholder={
              isListening
                ? "Speak your expense..."
                : "50 dinner with Sam yesterday, I had 20"
            }
            className="flex min-h-[100px] w-full rounded-md border border-input bg-input-bg px-3 py-2 text-base shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-ring-offset disabled:cursor-not-allowed disabled:opacity-50 md:text-sm resize-none"
            disabled={aiLoading}
            autoFocus
          />
        </div>
      </div>
      {aiError && (
        <Alert variant="destructive" className="rounded-lg">
          <div className="flex items-start justify-between gap-3">
            <AlertDescription className="text-destructive m-0">
              {aiError}
            </AlertDescription>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setAiError(null)}
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </Alert>
      )}
      <div className="flex gap-2">
        {showCancelButton && onCancel && (
          <Button
            type="button"
            variant="outline"
            size="default"
            onClick={onCancel}
            disabled={aiLoading}
            className="flex-1"
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          variant="default"
          size="default"
          disabled={aiLoading || !aiInputText.trim()}
          className="flex-1"
        >
          {aiLoading ? (
            <>
              <Loader2 className="h-4 w-4 text-foreground animate-spin" />
              Reading...
            </>
          ) : (
            <>
              <CornerDownLeft className="h-4 w-4" />
              Continue
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
