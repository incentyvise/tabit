import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

/** Currencies in use, most used first. */
export function useCurrencyOptions() {
  const { data } = useQuery({ ...orpc.currencies.queryOptions(), staleTime: 10 * 60_000 });
  return (data ?? []).map((c) => ({ value: c.currency, label: c.currency }));
}
