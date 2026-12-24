import type { ReactNode } from "react";
import { ChartColumn, Search } from "lucide-react";
import { Link } from "@/lib/navigation";

/** Two or three ways into the tab, under its balance. */
export function QuickLinks({ tabId, children }: { tabId: string; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 gap-2 px-3.5 pb-1 pt-2.5 *:flex *:h-11 *:min-w-0 *:flex-1 *:items-center *:justify-center *:gap-1.5 *:rounded-full *:bg-card *:text-[15px] *:font-medium *:text-soft *:transition-transform *:active:scale-[0.97] *:focus-visible:outline-2 *:focus-visible:outline-link [&_svg]:size-[17px]">
      {children}
      <Link to={`/tabs/${tabId}/spending`}>
        <ChartColumn /> Spending
      </Link>
      <Link to={`/tabs/${tabId}/search`}>
        <Search /> Search
      </Link>
    </div>
  );
}
