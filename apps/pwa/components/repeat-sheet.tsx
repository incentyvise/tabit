import { useState } from "react";
import { addDays } from "date-fns";
import { CalendarDays, Repeat2 } from "lucide-react";
import { Segmented } from "@/components/choice";
import { DateSheet } from "@/components/date-sheet";
import { Card, IconBubble, SettingRow } from "@/components/rows";
import { ScreenFooter, SectionTitle } from "@/components/screen";
import { PageSheet, Sheet, useOpenCount, useSheet, type SheetControl } from "@/components/sheet";
import { Stepper } from "@/components/stepper";
import { Button } from "@/components/ui/button";
import { formatAbsoluteDate } from "@/lib/format-date";
import { WEEKDAYS, dateFromKey, dateKey, ordinal, type Repeat } from "@/lib/repeat";
import { cn } from "@/lib/utils";

type RepeatSheetProps = {
  sheet: SheetControl;
  value: Repeat | null;
  /** The day of the expense, which suggests when it repeats. */
  expenseDate: Date;
  subtitle?: string;
  /** Null turns repeating off. */
  onDone: (value: Repeat | null) => void;
};

/** When an expense repeats, from when, and until when. */
export function RepeatSheet(props: RepeatSheetProps) {
  return <RepeatPage key={useOpenCount(props.sheet.open)} {...props} />;
}

type Mode = Repeat["schedule"]["type"];
type Ends = "never" | "date" | "count";

function RepeatPage({ sheet, value, expenseDate, subtitle, onDone }: RepeatSheetProps) {
  const first = dateKey(expenseDate);
  const schedule = value?.schedule;
  const [mode, setMode] = useState<Mode>(schedule?.type ?? "monthly_nth");
  const [day, setDay] = useState(
    schedule?.type === "monthly_nth" ? schedule.dayOfMonth : expenseDate.getDate(),
  );
  const [every, setEvery] = useState(
    schedule?.type === "interval_days" ? schedule.intervalDays : 7,
  );
  const [weekdays, setWeekdays] = useState<number[]>(
    schedule?.type === "weekly" ? schedule.weekdays : [expenseDate.getDay() || 7],
  );
  /** Empty: from this expense. */
  const [anchor, setAnchor] = useState(
    schedule?.type === "interval_days" && schedule.anchorDate > first ? schedule.anchorDate : "",
  );
  const [ends, setEnds] = useState<Ends>(
    value?.maxCount ? "count" : value?.endsOn ? "date" : "never",
  );
  const [endsOn, setEndsOn] = useState(value?.endsOn ?? null);
  const [count, setCount] = useState(value?.maxCount ?? 12);
  const anchorSheet = useSheet("repeat-from");
  const endSheet = useSheet("repeat-end");
  const daySheet = useSheet("repeat-day");
  const lastDay = endsOn && endsOn > first ? endsOn : null;

  function done() {
    onDone({
      schedule:
        mode === "monthly_nth"
          ? { type: mode, dayOfMonth: day }
          : mode === "interval_days"
            ? { type: mode, intervalDays: every, anchorDate: anchor }
            : { type: mode, weekdays: [...weekdays].sort((a, b) => a - b) },
      ...(ends === "date" && lastDay ? { endsOn: lastDay } : {}),
      ...(ends === "count" ? { maxCount: count } : {}),
    });
    sheet.close();
  }

  return (
    <>
      <PageSheet
        sheet={sheet}
        title="Repeat this expense"
        subtitle={subtitle}
        footer={
          <ScreenFooter>
            <Button size="lg" disabled={ends === "date" && !lastDay} onClick={done}>
              Set repeat
            </Button>
            {value && (
              <Button
                variant="ghost"
                onClick={() => {
                  onDone(null);
                  sheet.close();
                }}
              >
                Don’t repeat
              </Button>
            )}
          </ScreenFooter>
        }
      >
        <Segmented<Mode>
          label="How often"
          value={mode}
          onChange={setMode}
          options={[
            { value: "monthly_nth", label: "Monthly" },
            { value: "interval_days", label: "Every few days" },
            { value: "weekly", label: "Weekly" },
          ]}
        />
        <Card className="mt-3 py-2">
          {mode === "monthly_nth" && (
            <SettingRow
              icon={CalendarDays}
              label="Day of the month"
              value={ordinal(day)}
              onClick={daySheet.show}
            />
          )}
          {mode === "interval_days" && (
            <div className="flex min-h-14 items-center gap-3 px-1">
              <IconBubble icon={Repeat2} />
              <span className="flex-1">Every</span>
              <Stepper label="Days between" value={every} max={365} onChange={setEvery} />
              <span className="text-muted-foreground">{every === 1 ? "day" : "days"}</span>
            </div>
          )}
          {mode === "weekly" && (
            <div className="flex justify-between py-1.5" role="group" aria-label="Days of the week">
              {WEEKDAYS.map((name, i) => {
                const n = i + 1;
                const on = weekdays.includes(n);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    aria-label={name}
                    onClick={() =>
                      setWeekdays(
                        on
                          ? weekdays.length > 1
                            ? weekdays.filter((d) => d !== n)
                            : weekdays
                          : [...weekdays, n],
                      )
                    }
                    className="aspect-square w-[13%] max-w-[46px] rounded-full bg-quiet font-semibold text-soft transition-colors focus-visible:outline-2 focus-visible:outline-link aria-pressed:bg-primary aria-pressed:text-white"
                  >
                    {name[0]}
                  </button>
                );
              })}
            </div>
          )}
          {mode === "interval_days" && (
            <SettingRow
              icon={CalendarDays}
              label="Counted from"
              value={anchor ? formatAbsoluteDate(dateFromKey(anchor)) : "This expense"}
              onClick={anchorSheet.show}
            />
          )}
        </Card>
        {mode === "monthly_nth" && day > 28 && (
          <p className="px-1 pt-2 text-sm text-muted-foreground">
            In shorter months it’s added on the last day.
          </p>
        )}
        <SectionTitle>Ends</SectionTitle>
        <Segmented<Ends>
          label="Ends"
          value={ends}
          onChange={(next) => {
            setEnds(next);
            if (next === "date" && !endsOn) endSheet.show();
          }}
          options={[
            { value: "never", label: "Never" },
            { value: "date", label: "On a date" },
            { value: "count", label: "After a number" },
          ]}
        />
        {ends !== "never" && (
          <Card className="mt-3 py-2">
            {ends === "date" ? (
              <SettingRow
                icon={CalendarDays}
                label="Last date"
                value={lastDay ? formatAbsoluteDate(dateFromKey(lastDay)) : "Choose"}
                onClick={endSheet.show}
              />
            ) : (
              <div className="flex min-h-14 items-center gap-3 px-1">
                <IconBubble icon={Repeat2} />
                <span className="min-w-0 flex-1">Number of times</span>
                <Stepper label="Number of times" value={count} max={9999} onChange={setCount} />
              </div>
            )}
          </Card>
        )}
        <p className="px-1 pt-3 text-muted-foreground">
          This expense is the first one. The next ones are added on their day and show a repeat
          icon in the tab.
        </p>
      </PageSheet>
      <DateSheet
        sheet={anchorSheet}
        title="Counted from"
        shortcuts={false}
        min={expenseDate}
        value={anchor ? dateFromKey(anchor) : expenseDate}
        onChange={(d) => setAnchor(dateKey(d) === first ? "" : dateKey(d))}
      />
      <DateSheet
        sheet={endSheet}
        title="Last date"
        shortcuts={false}
        min={addDays(dateFromKey(first), 1)}
        value={lastDay ? dateFromKey(lastDay) : undefined}
        onChange={(d) => setEndsOn(dateKey(d))}
      />
      <Sheet sheet={daySheet} title="Day of the month">
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n === day}
              onClick={() => {
                setDay(n);
                daySheet.close();
              }}
              className={cn(
                "h-11 rounded-full font-medium active:bg-white/10 focus-visible:outline-2 focus-visible:outline-link",
                n === day && "bg-primary font-semibold",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
