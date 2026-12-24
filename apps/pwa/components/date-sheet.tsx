import { useEffect, useState } from "react";
import { subDays } from "date-fns";
import { Sheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";

/** Pick a day: two shortcuts for the usual ones, a calendar for the rest. */
export function DateSheet({
  sheet,
  value,
  onChange,
  title = "Choose a date",
  /** Today and Yesterday; off for dates ahead. */
  shortcuts = true,
  min,
}: {
  sheet: SheetControl;
  value: Date | undefined;
  onChange: (date: Date) => void;
  title?: string;
  shortcuts?: boolean;
  /** Earlier days can't be picked. */
  min?: Date;
}) {
  const [picked, setPicked] = useState(value);
  useEffect(() => {
    if (sheet.open) setPicked(value);
    // Only when it opens: `value` may be a new Date every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet.open]);

  function choose(date: Date) {
    onChange(date);
    sheet.close();
  }

  return (
    <Sheet sheet={sheet} title={title}>
      {shortcuts && (
        <div className="mt-3 flex gap-2.5 *:flex-1">
          <Button variant="quiet" size="sm" onClick={() => choose(new Date())}>
            Today
          </Button>
          <Button variant="quiet" size="sm" onClick={() => choose(subDays(new Date(), 1))}>
            Yesterday
          </Button>
        </div>
      )}
      <Calendar
        mode="single"
        className="my-3 w-full"
        selected={picked}
        defaultMonth={picked}
        disabled={min ? { before: min } : undefined}
        onSelect={(date) => date && setPicked(date)}
      />
      <Button size="lg" className="w-full" disabled={!picked} onClick={() => picked && choose(picked)}>
        Done
      </Button>
    </Sheet>
  );
}
