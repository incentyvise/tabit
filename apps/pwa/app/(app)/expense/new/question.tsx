import { useState } from "react";
import type { DraftQuestion } from "models";
import { ArrowLeft, ArrowUp, ChevronRight, CircleAlert, Loader2 } from "lucide-react";
import { Notice, Row } from "@/components/rows";
import { IconButton, Screen, ScreenFooter, ScreenHeader } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseExpenseAmount } from "@/lib/expense-form";

/** One thing the text left open: something to pick, or an amount to type. */
export function Question({
  text,
  question,
  loading,
  error,
  onBack,
  onAnswer,
}: {
  text: string;
  question: DraftQuestion;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onAnswer: (answer: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const parsed = parseExpenseAmount(amount);
  const bubble = "max-w-[85%] whitespace-pre-wrap break-words px-4 py-2.5";

  return (
    <Screen
      header={
        <ScreenHeader
          left={
            <IconButton label="Back to your text" onClick={onBack}>
              <ArrowLeft />
            </IconButton>
          }
          title="Quick question"
        />
      }
      className="flex flex-col gap-2.5 px-3.5 pb-4 pt-2"
      footer={
        question.options.length > 0 ? (
          <ScreenFooter>
            <Button variant="ghost" onClick={onBack}>
              Change what I wrote
            </Button>
          </ScreenFooter>
        ) : (
          <form
            className="flex items-center gap-2 border-t border-border px-3.5 pb-[max(0.625rem,var(--safe-bottom))] pt-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (parsed !== null && !loading) onAnswer(String(parsed));
            }}
          >
            <Input
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              aria-label="Amount"
              placeholder="Type the amount"
              className="rounded-full"
              value={amount}
              onChange={(e) => {
                const value = e.target.value.replace(",", ".");
                if (/^\d*\.?\d{0,2}$/.test(value)) setAmount(value);
              }}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              className="size-[50px]"
              disabled={parsed === null || loading}
            >
              <ArrowUp />
            </Button>
          </form>
        )
      }
    >
      <p className={`${bubble} self-end rounded-[20px_20px_6px_20px] bg-primary`}>{text}</p>
      <p
        aria-live="polite"
        className={`${bubble} flex items-center gap-2.5 self-start rounded-[20px_20px_20px_6px] bg-card`}
      >
        {question.text}
        {loading && <Loader2 size={16} aria-label="Working on it" className="shrink-0 animate-spin" />}
      </p>
      {question.options.length > 0 && (
        <div className="mt-2 divide-y divide-border">
          {question.options.map((o) => (
            <Row
              key={o.id}
              className="min-h-[68px] px-1"
              title={o.label}
              disabled={loading}
              right={<ChevronRight size={18} className="text-muted-foreground" />}
              onClick={() => onAnswer(o.id)}
            />
          ))}
        </div>
      )}
      {error && (
        <Notice icon={CircleAlert} tone="danger" title="That didn’t work">
          {error}
        </Notice>
      )}
    </Screen>
  );
}
