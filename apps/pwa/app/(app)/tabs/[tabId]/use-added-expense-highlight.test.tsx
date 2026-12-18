// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const nav = vi.hoisted(() => ({ search: "", set: vi.fn() }));
vi.mock("@/lib/navigation", () => ({
  useSearchParams: () => [new URLSearchParams(nav.search), nav.set],
}));

const { useAddedExpenseHighlight, ADDED_HIGHLIGHT_MS } = await import(
  "./use-added-expense-highlight"
);

function List({
  ids,
  settled,
  hasMore = false,
  loadMore = () => {},
}: {
  ids?: string[];
  settled: boolean;
  hasMore?: boolean;
  loadMore?: () => void;
}) {
  const highlighted = useAddedExpenseHighlight(ids, settled, { hasMore, loadMore });
  return (
    <ul>
      {(ids ?? []).map((id) => (
        <li key={id} data-expense-id={id} data-on={highlighted.has(id) || undefined} />
      ))}
    </ul>
  );
}
const on = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-on]")).map(
    (el) => el.dataset.expenseId,
  );

beforeEach(() => {
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

test("scrolls to the new expense, highlights it briefly and drops ?added", () => {
  nav.search = "added=e2";
  render(<List ids={["e1", "e2"]} settled />);
  expect(on()).toEqual(["e2"]);
  expect(nav.set).toHaveBeenCalledWith(expect.any(Function), {
    replace: true,
    resetScroll: false,
  });
  expect(nav.set.mock.calls[0]![0](new URLSearchParams("added=e2&x=1")).toString()).toBe("x=1");
  act(() => void vi.runOnlyPendingTimers());
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();
  act(() => void vi.advanceTimersByTime(ADDED_HIGHLIGHT_MS));
  expect(on()).toEqual([]);
});

test("waits for the refetch while the cached list lacks it, then gives up quietly when nothing is older", () => {
  nav.search = "added=e9";
  const view = render(<List ids={["e1"]} settled={false} />);
  expect(nav.set).not.toHaveBeenCalled();
  view.rerender(<List ids={["e1"]} settled />);
  expect(nav.set).toHaveBeenCalledOnce();
  expect(on()).toEqual([]);
});

test("loads older pages until it finds an expense dated further back", () => {
  nav.search = "added=e3";
  const loadMore = vi.fn();
  const view = render(<List ids={["e1"]} settled hasMore loadMore={loadMore} />);
  expect(loadMore).toHaveBeenCalledOnce();
  expect(nav.set).not.toHaveBeenCalled();
  view.rerender(<List ids={["e1", "e2"]} settled={false} hasMore loadMore={loadMore} />);
  view.rerender(<List ids={["e1", "e2"]} settled hasMore loadMore={loadMore} />);
  expect(loadMore).toHaveBeenCalledTimes(2);
  view.rerender(<List ids={["e1", "e2", "e3"]} settled hasMore={false} loadMore={loadMore} />);
  expect(nav.set).toHaveBeenCalledOnce();
  expect(on()).toEqual(["e3"]);
});
