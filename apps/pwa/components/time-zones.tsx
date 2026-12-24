import { useMemo, useState } from "react";
import { OptionRow } from "@/components/choice";
import { PageSheet, type SheetControl } from "@/components/sheet";
import { Input } from "@/components/ui/input";
import { getSupportedIanaTimeZones } from "@/lib/iana-timezones";

/** "America/Argentina/Buenos_Aires" -> "Buenos Aires" and "America, Argentina". */
function zoneLabel(zone: string): { city: string; region: string } {
  if (zone === "UTC") return { city: "UTC", region: "Coordinated Universal Time" };
  const parts = zone.replace(/_/g, " ").split("/");
  return { city: parts.pop()!, region: parts.join(", ") };
}

export const zoneCity = (zone: string) => zoneLabel(zone).city;

/** Search and pick a time zone. The suggested one comes first. */
export function TimeZoneList({
  value,
  onChange,
  suggested,
  disabled,
}: {
  value: string;
  onChange: (zone: string) => void;
  suggested?: string | null;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  // The picked one moves to the top next time, not under the finger.
  const [first] = useState(value);
  const zones = useMemo(() => {
    const all = [
      ...new Set([...(suggested ? [suggested] : []), first, ...getSupportedIanaTimeZones()]),
    ];
    const q = query.trim().toLowerCase();
    return q ? all.filter((z) => z.replace(/[_/]/g, " ").toLowerCase().includes(q)) : all;
  }, [query, suggested, first]);

  return (
    <>
      <Input
        type="search"
        aria-label="Search time zones"
        placeholder="Search time zones"
        autoCorrect="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <fieldset disabled={disabled} className="mt-2 min-w-0">
        {zones.map((zone) => {
          const { city, region } = zoneLabel(zone);
          return (
            <OptionRow
              key={zone}
              title={city}
              subtitle={zone === suggested ? `${region}, suggested for you` : region}
              selected={zone === value}
              onSelect={() => onChange(zone)}
            />
          );
        })}
        {zones.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">No time zone found.</p>
        )}
      </fieldset>
    </>
  );
}

export function TimeZonePicker({
  sheet,
  value,
  onChange,
  suggested,
}: {
  sheet: SheetControl;
  value: string;
  onChange: (zone: string) => void;
  suggested?: string | null;
}) {
  return (
    <PageSheet sheet={sheet} title="Time zone" subtitle="For repeats and dates">
      <TimeZoneList
        value={value}
        suggested={suggested}
        onChange={(zone) => {
          onChange(zone);
          sheet.close();
        }}
      />
    </PageSheet>
  );
}
