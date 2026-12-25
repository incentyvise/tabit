import {
  createElement,
  useCallback,
  useMemo,
  type ComponentProps,
  type MouseEvent,
} from "react";
import {
  Link as TanStackLink,
  useNavigate as useTanStackNavigate,
  useParams as useTanStackParams,
  useLocation,
  useRouter,
  useRouterState,
  type NavigateOptions,
} from "@tanstack/react-router";
import { openKeyboardFor } from "@/lib/open-keyboard";

export { useLocation, useRouter };

type NavigateTo = Parameters<ReturnType<typeof useTanStackNavigate>>[0];

/**
 * An in-app path ("/tabs?x=1"), or `fallback` for anything else: absolute
 * URLs, protocol-relative "//host", backslash tricks, or missing values.
 * Use for every redirect target that comes from the URL (callbackURL, returnTo).
 */
export function safeInternalPath(
  value: string | null | undefined,
  fallback: string,
): string {
  if (!value || !value.startsWith("/") || /^\/[\\/]/.test(value)) {
    return fallback;
  }
  try {
    const url = new URL(value, "https://app.invalid");
    if (url.origin !== "https://app.invalid") return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

/**
 * An open sheet has its own history entry (components/sheet.tsx). Leaving from
 * it replaces that entry, so going back lands on the page, not on a leftover.
 */
function hasOpenSheet(state: { sheets?: string[] }): boolean {
  return (state.sheets?.length ?? 0) > 0;
}

/** Stable across renders (safe in effect dependency arrays). */
export function useNavigate() {
  const navigate = useTanStackNavigate();
  const router = useRouter();
  return useCallback(
    (
      to: string | number | NavigateTo,
      options?: { replace?: boolean; state?: unknown; resetScroll?: boolean },
    ) => {
      if (typeof to === "number") {
        router.history.go(to);
        return;
      }
      const replace =
        options?.replace ?? (hasOpenSheet(router.latestLocation.state) || undefined);
      if (typeof to === "string") {
        // `to` is a path only; a query/hash (e.g. a returnTo URL) needs `href`.
        // Only same-origin paths go through `href`, which would otherwise
        // follow an absolute URL off-site.
        if (/[?#]/.test(to)) {
          return router.navigate({
            href: safeInternalPath(to, "/tabs"),
            replace,
            state: options?.state,
            resetScroll: options?.resetScroll,
          } as NavigateOptions);
        }
        return navigate({
          to,
          replace,
          state: options?.state,
          resetScroll: options?.resetScroll,
        } as NavigateOptions);
      }
      return navigate(to);
    },
    [navigate, router],
  );
}

/**
 * Back that never dead-ends: when the app was opened directly on this page
 * (deep link, push notification) there is no in-app history entry, so fall
 * back to the page's logical parent.
 */
export function useGoBack() {
  const router = useRouter();
  const navigate = useNavigate();
  return useCallback(
    (fallbackHref: string) => {
      if (router.history.canGoBack()) router.history.back();
      else void navigate(fallbackHref, { replace: true });
    },
    [router, navigate],
  );
}

/** Goes a step back and puts `href` in place of the page that was there. */
export function useReplacePrevious() {
  const router = useRouter();
  const navigate = useNavigate();
  return useCallback(
    (href: string) => {
      if (!router.history.canGoBack()) {
        void navigate(href, { replace: true });
        return;
      }
      const unsubscribe = router.history.subscribe(() => {
        unsubscribe();
        void navigate(href, { replace: true });
      });
      router.history.back();
    },
    [router, navigate],
  );
}

export function useParams<
  T extends Record<string, string | undefined> = Record<string, string>,
>(): T {
  return useTanStackParams({ strict: false } as never) as T;
}

type AppLinkProps = Omit<ComponentProps<typeof TanStackLink>, "to"> & {
  to: string;
};

export function Link(props: AppLinkProps) {
  const inSheet = useRouterState({ select: (s) => hasOpenSheet(s.location.state) });
  return createElement(TanStackLink, {
    ...(inSheet ? { replace: true } : {}),
    ...(props as ComponentProps<typeof TanStackLink>),
    to: props.to as ComponentProps<typeof TanStackLink>["to"],
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      (props.onClick as ((e: MouseEvent<HTMLAnchorElement>) => void) | undefined)?.(e);
      // Not when it opens in a new browser tab.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      openKeyboardFor(props.to);
    },
  });
}

export function useSearchParams(): [
  URLSearchParams,
  (
    next:
      | URLSearchParams
      | Record<string, string>
      | ((prev: URLSearchParams) => URLSearchParams),
    options?: { replace?: boolean; resetScroll?: boolean },
  ) => void,
] {
  const location = useLocation();
  const navigate = useNavigate();
  const searchStr = location.searchStr ?? "";
  // Same identity while the query string is unchanged (safe in effect deps).
  const searchParams = useMemo(() => new URLSearchParams(searchStr), [searchStr]);

  const setSearchParams = (
    next:
      | URLSearchParams
      | Record<string, string>
      | ((prev: URLSearchParams) => URLSearchParams),
    options?: { replace?: boolean; resetScroll?: boolean },
  ) => {
    const prev = new URLSearchParams(location.searchStr ?? "");
    const resolved =
      typeof next === "function"
        ? next(prev)
        : next instanceof URLSearchParams
          ? next
          : new URLSearchParams(next);
    const qs = resolved.toString();
    // Go through the router (raw pushState would drop its history index/key,
    // breaking canGoBack and scroll restoration).
    void navigate(location.pathname + (qs ? `?${qs}` : "") + (location.hash ? `#${location.hash}` : ""), {
      replace: options?.replace,
      resetScroll: options?.resetScroll,
    });
  };

  return [searchParams, setSearchParams];
}
