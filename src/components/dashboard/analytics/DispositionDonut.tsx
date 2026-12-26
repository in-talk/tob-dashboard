import { useMemo } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { AggregatedTotals, DispoTotal } from "@/utils/dispositionMeta";
import ChartCard from "./ChartCard";

// Donut of disposition composition. Center shows total calls. Right side is a
// scrollable legend with count + share, so the mix is readable at a glance.
export default function DispositionDonut({
  totals,
  isLoading,
}: {
  totals: AggregatedTotals;
  isLoading: boolean;
}) {
  const data = useMemo(() => totals.perDisposition, [totals]);
  const isEmpty = !isLoading && data.length === 0;

  return (
    <ChartCard
      title="Disposition Mix"
      subtitle="Share of each outcome across all calls"
      isLoading={isLoading}
      isEmpty={isEmpty}
    >
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="relative w-full sm:w-[220px] h-[220px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="count"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={62}
                outerRadius={92}
                paddingAngle={1.5}
                stroke="none"
                animationDuration={700}
              >
                {data.map((d) => (
                  <Cell key={d.key} fill={d.color} />
                ))}
              </Pie>
              <Tooltip content={<DonutTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          {/* Center total overlay */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
              {totals.totalCalls.toLocaleString()}
            </span>
            <span className="text-[11px] text-gray-500">total calls</span>
          </div>
        </div>

        <ul className="flex-1 w-full grid grid-cols-2 gap-x-4 gap-y-1.5 max-h-[220px] overflow-y-auto pr-1">
          {data.map((d) => (
            <li key={d.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: d.color }}
                />
                <span className="text-gray-700 dark:text-gray-300 truncate">
                  {d.label}
                </span>
              </span>
              <span className="text-gray-500 tabular-nums shrink-0">
                {d.count.toLocaleString()} · {d.pct.toFixed(1)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

interface TooltipPayload {
  payload: DispoTotal;
}

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-2 rounded-lg shadow-xl">
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: d.color }} />
        <span className="text-xs font-semibold text-gray-800 dark:text-gray-200">
          {d.label}
        </span>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {d.count.toLocaleString()} calls · {d.pct.toFixed(1)}%
      </p>
    </div>
  );
}
