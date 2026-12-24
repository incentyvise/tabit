import type { ReactNode } from "react";

/** Numbered things to do, one after the other. */
export function Steps({ steps }: { steps: ReactNode[] }) {
  return (
    <ol className="grid gap-3.5 px-1 pt-2 text-[17px]">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3.5">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-quiet text-[15px] font-semibold text-quiet-foreground"
          >
            {i + 1}
          </span>
          <div className="min-w-0 flex-1 pt-0.5">{step}</div>
        </li>
      ))}
    </ol>
  );
}

/** Steps with a picture of what to look for on each. */
export function IconSteps({ steps }: { steps: { icon: ReactNode; text: ReactNode }[] }) {
  return (
    <ol className="grid gap-[22px] pt-8 text-left text-lg leading-snug">
      {steps.map((step, i) => (
        <li key={i} className="flex items-center gap-4">
          {step.icon}
          <span className="min-w-0 flex-1">{step.text}</span>
        </li>
      ))}
    </ol>
  );
}
