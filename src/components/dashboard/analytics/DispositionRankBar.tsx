import { useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Cell,
  ResponsiveContainer,
  Tooltip,
  LabelList,
} from "recharts";
import type { AggregatedTotals, DispoTotal } from "@/utils/dispositionMeta";
import ChartCard from "./ChartCard";

// Horizontal bar of dispositions ranked high→low by call count. The single
// clearest "what's happening" view — you read the order top to bottom.
export default function DispositionRankBar({
  totals,
  isLoading,
}: {
  totals: AggregatedTotals;
  isLoading: boolean;
}) {
  const data = useMemo(() => totals.perDisposition, [totals]);
  const isEmpty = !isLoading && data.length === 0;

  // Give each bar row ~34px so long lists stay readable (scrolls if tall).
  const height = Math.max(240, data.length * 34 + 16);

  return (
    <ChartCard
      title="Disposition Ranking"
      subtitle="Call outcomes by volume, highest first"
      isLoading={isLoading}
      isEmpty={isEmpty}
    >
      <div className="w-full overflow-y-auto max-h-[360px]">
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 44, left: 8, bottom: 4 }}
            barCategoryGap={6}
          >
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="label"
              width={62}
              tickLine={false}
              axisLine={false}
              style={{ fontSize: "12px", fill: "currentColor" }}
              className="text-gray-500"
            />
            <Tooltip cursor={{ fill: "currentColor", className: "text-gray-100 dark:text-gray-800", opacity: 0.4 }} content={<RankTooltip />} />
            <Bar dataKey="count" radius={[0, 6, 6, 0]} animationDuration={700}>
              {data.map((d) => (
                <Cell key={d.key} fill={d.color} />
              ))}
              <LabelList
                dataKey="count"
                position="right"
                style={{ fontSize: "11px", fill: "currentColor" }}
                className="text-gray-600 dark:text-gray-300"
                formatter={(v: unknown) => Number(v).toLocaleString()}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

interface TooltipPayload {
  payload: DispoTotal;
}

function RankTooltip({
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
        <span className="text-xs font-semibold text-gray-800 dark:text-gray-200">{d.label}</span>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {d.count.toLocaleString()} calls · {d.pct.toFixed(1)}%
      </p>
    </div>
  );
}
