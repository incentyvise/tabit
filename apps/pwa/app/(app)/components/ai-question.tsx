import { useState } from "react";
import type { DraftQuestion } from "models";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseExpenseAmount } from "@/lib/expense-form";

/** One thing the text left open: buttons to pick from, or an amount to type. */
export function AiQuestion({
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
  const parsedAmount = parseExpenseAmount(amount);

  return (
    <div className="space-y-4">
      <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onBack} disabled={loading}>
        <ArrowLeft /> Edit text
      </Button>
      <p className="line-clamp-3 break-words text-sm text-muted-foreground">{text}</p>
      <h2 className="flex items-center gap-2 text-lg font-semibold" aria-live="polite">
        {question.text}
        {loading ? <Loader2 className="size-4 animate-spin" aria-label="Loading" /> : null}
      </h2>
      {question.options.length > 0 ? (
        <div className="flex flex-col gap-2">
          {question.options.map((o) => (
            <Button
              key={o.id}
              type="button"
              variant="outline"
              className="h-auto min-h-12 justify-start whitespace-normal text-left text-base"
              disabled={loading}
              onClick={() => onAnswer(o.id)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (parsedAmount != null && !loading) onAnswer(String(parsedAmount));
          }}
        >
          <Input
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            aria-label="Amount"
            placeholder="0.00"
            className="h-12 flex-1"
            value={amount}
            onChange={(e) => {
              if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setAmount(e.target.value);
            }}
          />
          <Button type="submit" className="h-12" disabled={parsedAmount == null || loading}>
            Continue
          </Button>
        </form>
      )}
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
