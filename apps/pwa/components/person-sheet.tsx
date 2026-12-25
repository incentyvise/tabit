import { Check } from "lucide-react";
import { Face, type Person } from "@/components/face";
import { Row } from "@/components/rows";
import { Sheet, type SheetControl } from "@/components/sheet";

export type PersonOption = {
  participantId: string;
  name: string;
  username?: string | null;
  person: Person;
};

export function PersonSheet({
  sheet,
  title,
  people,
  value,
  onChange,
}: {
  sheet: SheetControl;
  title: string;
  people: readonly PersonOption[];
  value: string | null | undefined;
  onChange: (participantId: string) => void;
}) {
  return (
    <Sheet sheet={sheet} title={title}>
      <div className="mt-2">
        {people.map((p) => (
          <Row
            key={p.participantId}
            className="px-1"
            icon={<Face person={p.person} size={44} />}
            title={p.name}
            subtitle={
              p.person.placeholder ? "No account" : p.username ? `@${p.username}` : undefined
            }
            aria-pressed={p.participantId === value}
            right={
              p.participantId === value && <Check size={20} className="shrink-0 text-link" />
            }
            onClick={() => {
              onChange(p.participantId);
              sheet.close();
            }}
          />
        ))}
      </div>
    </Sheet>
  );
}
