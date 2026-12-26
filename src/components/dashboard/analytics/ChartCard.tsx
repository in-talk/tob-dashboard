import { ReloadIcon } from "@radix-ui/react-icons";
import type { ReactNode } from "react";

// Shared card shell for the analytics charts so they all share the same header,
// border, loading affordance, and empty state — matching DispositionChart.
export default function ChartCard({
  title,
  subtitle,
  isLoading,
  isEmpty,
  emptyLabel = "No data for this selection",
  actions,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  isLoading?: boolean;
  isEmpty?: boolean;
  emptyLabel?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl bg-white dark:bg-sidebar border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden min-w-0 flex flex-col ${className}`}
    >
      <div className="py-3 sm:py-4 px-4 sm:px-6 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center gap-2 bg-gray-50/50 dark:bg-gray-900/20">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100 truncate">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-gray-500 truncate">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {actions}
          {isLoading && (
            <span className="flex gap-1.5 items-center text-sm text-blue-500 font-medium">
              <ReloadIcon className="animate-spin w-4 h-4" />
            </span>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4 flex-1 min-h-0">
        {isEmpty && !isLoading ? (
          <div className="flex items-center justify-center h-full min-h-[220px] text-sm text-gray-400">
            {emptyLabel}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
