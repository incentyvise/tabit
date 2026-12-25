import { wordmark } from "design/wordmark";

/** The Tab wordmark. The letters take the text color. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={wordmark.viewBox} role="img" aria-label="Tab" className={className}>
      <path fill="currentColor" d={wordmark.letters} />
      <path fill="var(--dot)" d={wordmark.dot} />
    </svg>
  );
}
