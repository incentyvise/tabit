import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Hand } from "lucide-react";
import { MAX_POKES_PER_PUSH } from "shared";
import { toast } from "sonner";
import { Face, type Person } from "@/components/face";
import { api } from "@/lib/api-client";

/** After this long without a tap, the pokes so far go out as one push. */
const PAUSE_MS = 900;

type FlyingHand = { id: number; x: number; turn: number };

/** A friend's face to poke, as often as you like. */
export function PokeFace({
  friendTabId,
  person,
  name,
}: {
  friendTabId: string;
  person: Person;
  name: string;
}) {
  const { poke, count } = usePoke(friendTabId);
  const face = useRef<HTMLSpanElement>(null);
  const nextId = useRef(0);
  const [hands, setHands] = useState<FlyingHand[]>([]);

  function onClick() {
    poke();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = nextId.current++;
    face.current?.animate(
      [
        { transform: "none" },
        { transform: `scale(0.86, 0.94) rotate(${id % 2 ? 9 : -9}deg)` },
        { transform: "scale(1.06)" },
        { transform: "none" },
      ],
      260,
    );
    setHands((all) => [
      ...all,
      { id, x: Math.random() * 140 - 70, turn: Math.random() * 90 - 45 },
    ]);
  }

  return (
    <div className="relative mx-auto -mt-7 w-fit">
      <button
        type="button"
        aria-label={`Poke ${name}`}
        onClick={onClick}
        className="relative block touch-manipulation select-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-white"
      >
        <span ref={face} className="block">
          <Face
            person={person}
            size={84}
            className="ring-4 ring-white/18 [@media(max-height:640px)]:size-14!"
          />
        </span>
        <span
          aria-hidden
          className="absolute -bottom-1.5 -right-3 grid size-9 place-items-center rounded-full bg-sunny text-on-sunny ring-3 ring-primary"
        >
          <Hand size={18} />
        </span>
        {hands.map((h) => (
          <span
            key={h.id}
            aria-hidden
            onAnimationEnd={() => setHands((all) => all.filter((x) => x.id !== h.id))}
            style={{ "--poke-x": `${h.x}px`, "--poke-turn": `${h.turn}deg` } as CSSProperties}
            className="pointer-events-none absolute left-1/2 top-1/3 animate-[poke-fly_700ms_ease-out_forwards] text-2xl"
          >
            👉
          </span>
        ))}
      </button>
      <span role="status" className="pointer-events-none absolute left-full top-0 ml-2">
        {count > 0 && (
          <span className="block rounded-full bg-sunny px-3 py-0.5 font-display text-lg font-semibold text-on-sunny">
            <span className="sr-only">Poked </span>×{count}
          </span>
        )}
      </span>
    </div>
  );
}

/** Counts quick taps and sends them together, so a burst is one notification. */
export function usePoke(friendTabId: string) {
  const pending = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [count, setCount] = useState(0);

  const send = useCallback(() => {
    clearTimeout(timer.current);
    const pokes = pending.current;
    pending.current = 0;
    setCount(0);
    if (pokes === 0) return;
    void api.friends.poke(friendTabId, pokes).then((result) => {
      if (!result.success) toast.error(result.error ?? "Couldn’t poke them");
    });
  }, [friendTabId]);

  const poke = useCallback(() => {
    pending.current += 1;
    setCount(pending.current);
    clearTimeout(timer.current);
    if (pending.current >= MAX_POKES_PER_PUSH) send();
    else timer.current = setTimeout(send, PAUSE_MS);
  }, [send]);

  // Leaving the tab or the app right after a tap still sends it.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && send();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      send();
    };
  }, [send]);

  return { poke, count };
}
