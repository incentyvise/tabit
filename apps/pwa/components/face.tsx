import type { CSSProperties } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { cn } from "@/lib/utils";

export type Person = {
  /** User id, or participant id for someone without an account. */
  id: string;
  name?: string | null;
  placeholder?: boolean;
};

/** A person's face; people without an account get their initial in a dashed ring. */
export function Face({
  person,
  size = 40,
  className,
  style,
}: {
  person: Person;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const box = { width: size, height: size, ...style };
  if (person.placeholder) {
    return (
      <span
        aria-hidden
        style={{ ...box, fontSize: size * 0.42 }}
        className={cn(
          "grid shrink-0 place-items-center rounded-full border-2 border-dashed border-[#5b6070] bg-background font-semibold uppercase leading-none text-soft",
          className,
        )}
      >
        {(person.name ?? "?").trim().charAt(0) || "?"}
      </span>
    );
  }
  return (
    <UserAvatar userId={person.id} className={cn("shrink-0", className)} style={box} />
  );
}

/** Up to three faces in one round-ish mark, for a tab. */
export function FaceGroup({
  people,
  name,
  size = 46,
  className,
}: {
  people: Person[];
  /** The tab's; its initial stands in while nobody else is there. */
  name?: string;
  size?: number;
  className?: string;
}) {
  const shown = people.slice(0, 3);
  if (shown.length <= 1) {
    return shown[0] ? (
      <Face person={shown[0]} size={size} className={className} />
    ) : (
      <span
        style={{ width: size, height: size }}
        className={cn(
          "grid shrink-0 place-items-center rounded-full bg-quiet font-display text-lg font-semibold uppercase text-quiet-foreground",
          className,
        )}
      >
        {name?.trim().charAt(0)}
      </span>
    );
  }
  const face = size * 0.58;
  const right = size - face;
  const spots =
    shown.length === 2
      ? [
          [0, 0],
          [right, right],
        ]
      : [
          [right / 2, 0],
          [0, right],
          [right, right],
        ];
  return (
    <span
      style={{ width: size, height: size }}
      className={cn("relative block shrink-0", className)}
    >
      {shown.map((person, i) => (
        <Face
          key={person.id}
          person={person}
          size={face}
          className="absolute ring-2 ring-background"
          style={{ left: spots[i]![0], top: spots[i]![1] }}
        />
      ))}
    </span>
  );
}
