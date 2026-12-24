import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Lines of a list that is on its way. */
export function RowsSkeleton({
  count = 5,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div aria-busy="true" aria-label="Loading" className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex min-h-[62px] items-center gap-3 px-5">
          <Skeleton className="size-[46px] shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-36 rounded-full" />
            <Skeleton className="h-3 w-24 rounded-full" />
          </div>
          <Skeleton className="h-4 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Messages of a tab: theirs left, yours right. */
export function FeedSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2 px-3.5 py-4">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton
          key={i}
          className={cn("h-[60px] w-[75%] rounded-[20px]", i % 3 === 1 && "self-end")}
        />
      ))}
    </div>
  );
}

/** One expense or payment. */
export function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="grid justify-items-center gap-4 p-4">
      <Skeleton className="size-[76px] rounded-full" />
      <Skeleton className="h-12 w-44 rounded-full" />
      <Skeleton className="h-4 w-52 rounded-full" />
      <Skeleton className="mt-2 h-40 w-full rounded-3xl" />
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-4 p-4">
      <Skeleton className="h-[50px] w-full rounded-2xl" />
      <Skeleton className="h-40 w-full rounded-3xl" />
      <Skeleton className="h-28 w-full rounded-3xl" />
    </div>
  );
}
