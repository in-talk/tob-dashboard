import { useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { DispositionGraph } from "@/utils/transformGraphData";
import { buildVolumeSeries, DISPO_BY_KEY } from "@/utils/dispositionMeta";
import ChartCard from "./ChartCard";

// Stacked bars of absolute call COUNTS per interval, split by disposition.
// Complements the % area chart: this shows volume (how many), the area chart
// shows rate (what share). Together they answer "busy?" and "pattern?".
export default function VolumeOverTimeChart({
  series,
  isLoading,
}: {
  series: DispositionGraph[];
  isLoading: boolean;
}) {
  const { data, activeKeys } = useMemo(
    () => buildVolumeSeries(series ?? []),
    [series]
  );
  const isEmpty = !isLoading && data.length === 0;

  return (
    <ChartCard
      title="Call Volume Over Time"
      subtitle="Calls per interval, stacked by disposition"
      isLoading={isLoading}
      isEmpty={isEmpty}
    >
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="currentColor"
            className="text-gray-200 dark:text-gray-800"
          />
          <XAxis
            dataKey="label"
            interval="preserveStartEnd"
            style={{ fontSize: "10px", fill: "currentColor" }}
            className="text-gray-500"
            axisLine={false}
            tickLine={false}
            height={70}
            angle={-45}
            textAnchor="end"
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            style={{ fontSize: "11px", fill: "currentColor" }}
            className="text-gray-500"
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <Tooltip content={<VolumeTooltip />} cursor={{ fill: "currentColor", className: "text-gray-100 dark:text-gray-800", opacity: 0.4 }} />
          {activeKeys.map((key, i) => {
            const meta = DISPO_BY_KEY[key];
            return (
              <Bar
                key={key}
                dataKey={meta.label}
                stackId="vol"
                fill={meta.color}
                // round only the top-most bar's corners
                radius={i === activeKeys.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                animationDuration={700}
                maxBarSize={48}
              />
            );
          })}
        </BarChart>
      </ResponsiveContainer>

      <div className="mt-3 flex items-center justify-center flex-wrap gap-x-3 gap-y-1.5">
        {activeKeys.map((key) => {
          const meta = DISPO_BY_KEY[key];
          return (
            <span key={key} className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: meta.color }} />
              {meta.label}
            </span>
          );
        })}
      </div>
    </ChartCard>
  );
}

interface TooltipItem {
  name: string;
  value: number;
  color: string;
}

function VolumeTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipItem[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const visible = payload.filter((p) => Number(p.value) > 0);
  const total = visible.reduce((s, p) => s + Number(p.value), 0);
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-3 rounded-lg shadow-xl max-w-[220px]">
      <div className="flex items-center justify-between gap-4 border-b border-gray-100 dark:border-gray-800 pb-1 mb-1.5">
        <span className="text-xs font-bold text-gray-500">{label}</span>
        <span className="text-xs font-bold text-gray-700 dark:text-gray-300">{total.toLocaleString()}</span>
      </div>
      <div className="space-y-1">
        {visible
          .sort((a, b) => Number(b.value) - Number(a.value))
          .map((p) => (
            <div key={p.name} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                <span className="text-xs text-gray-700 dark:text-gray-300">{p.name}</span>
              </span>
              <span className="text-xs font-semibold tabular-nums" style={{ color: p.color }}>
                {Number(p.value).toLocaleString()}
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}
