import type { ReactNode } from "react";

/**
 * The bottom bar's icons. Each has the dot from the logo in it, which turns
 * blue on the current page (the link's `aria-current`).
 */
function NavIcon({ children, dot }: { children: ReactNode; dot: ReactNode }) {
  return (
    <svg
      width={25}
      height={25}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
      <g stroke="none" className="fill-current group-aria-[current=page]:fill-dot">
        {dot}
      </g>
    </svg>
  );
}

/** A receipt; the dot is the total. */
export function TabsIcon() {
  return (
    <NavIcon dot={<rect x="14.2" y="14.8" width="6" height="6" rx="1.8" />}>
      <path d="M18.5 11V5.5a2 2 0 0 0-2-2h-9a2 2 0 0 0-2 2v15l3-2 2.5 1.7" />
      <path d="M9.5 8.5h5M9.5 12.7h1.7" />
    </NavIcon>
  );
}

/** A bell; the dot is the clapper. */
export function ActivityIcon() {
  return (
    <NavIcon dot={<rect x="9.5" y="18" width="5" height="5" rx="1.5" />}>
      <path d="M12 2.7a5.5 5.5 0 0 0-5.5 5.5c0 3.4-1.1 4.7-1.9 5.9-.4.7 0 1.5.8 1.5h13.2c.8 0 1.2-.8.8-1.5-.8-1.2-1.9-2.5-1.9-5.9A5.5 5.5 0 0 0 12 2.7z" />
    </NavIcon>
  );
}

/** A magnifying glass; the dot is the handle. */
export function SearchIcon() {
  return (
    <NavIcon
      dot={
        <rect
          x="15.7"
          y="16.2"
          width="5.2"
          height="5.2"
          rx="1.56"
          transform="rotate(45 18.7 18.7)"
        />
      }
    >
      <circle cx="10" cy="10" r="6.8" />
    </NavIcon>
  );
}
