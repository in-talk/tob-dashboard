import { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  LabelList,
} from "recharts";
import type { AgentReportRow } from "@/utils/transformAgentData";
import ChartCard from "./ChartCard";

type Metric = "calls" | "transferRate";

interface AgentRow {
  name: string;
  totalCalls: number;
  xferCount: number;
  transferRate: number;
}

const BAR_COLOR = "#3b82f6";
const RATE_COLOR = "#f97316";

// Turns the agent table into a ranked bar chart. Two views: raw call volume, or
// transfer rate (transfers ÷ that agent's calls). Top performers are obvious at
// a glance; the full table still lives below for the exact numbers.
export default function AgentLeaderboard({
  agentReport,
  isLoading,
}: {
  agentReport: AgentReportRow[];
  isLoading: boolean;
}) {
  const [metric, setMetric] = useState<Metric>("calls");

  const rows: AgentRow[] = useMemo(() => {
    const mapped = (agentReport ?? []).map((a) => {
      const xferCount = parseInt(a.xfer?.count ?? "0", 10) || 0;
      return {
        name: a.agentName || "—",
        totalCalls: a.totalCalls || 0,
        xferCount,
        transferRate: a.totalCalls > 0 ? (xferCount / a.totalCalls) * 100 : 0,
      };
    });
    const sortKey = metric === "calls" ? "totalCalls" : "transferRate";
    return mapped
      .filter((r) => r.totalCalls > 0)
      .sort((a, b) => b[sortKey] - a[sortKey])
      .slice(0, 12);
  }, [agentReport, metric]);

  const isEmpty = !isLoading && rows.length === 0;
  const height = Math.max(240, rows.length * 32 + 16);
  const color = metric === "calls" ? BAR_COLOR : RATE_COLOR;

  return (
    <ChartCard
      title="Agent Leaderboard"
      subtitle={metric === "calls" ? "Top agents by call volume" : "Top agents by transfer rate"}
      isLoading={isLoading}
      isEmpty={isEmpty}
      actions={
        <div className="flex rounded-md border border-gray-200 dark:border-gray-700 overflow-hidden text-xs">
          <button
            onClick={() => setMetric("calls")}
            className={`px-2.5 py-1 transition-colors ${
              metric === "calls"
                ? "bg-blue-500 text-white"
                : "text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            Calls
          </button>
          <button
            onClick={() => setMetric("transferRate")}
            className={`px-2.5 py-1 transition-colors ${
              metric === "transferRate"
                ? "bg-orange-500 text-white"
                : "text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            Transfer %
          </button>
        </div>
      }
    >
      <div className="w-full overflow-y-auto max-h-[380px]">
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 4, right: 48, left: 8, bottom: 4 }}
            barCategoryGap={5}
          >
            <XAxis type="number" hide domain={metric === "transferRate" ? [0, 100] : undefined} />
            <YAxis
              type="category"
              dataKey="name"
              width={110}
              tickLine={false}
              axisLine={false}
              style={{ fontSize: "11px", fill: "currentColor" }}
              className="text-gray-500"
              tickFormatter={(v: string) => (v.length > 16 ? v.slice(0, 15) + "…" : v)}
            />
            <Tooltip
              cursor={{ fill: "currentColor", className: "text-gray-100 dark:text-gray-800", opacity: 0.4 }}
              content={<LeaderboardTooltip metric={metric} />}
            />
            <Bar
              dataKey={metric === "calls" ? "totalCalls" : "transferRate"}
              fill={color}
              radius={[0, 6, 6, 0]}
              animationDuration={700}
            >
              <LabelList
                dataKey={metric === "calls" ? "totalCalls" : "transferRate"}
                position="right"
                style={{ fontSize: "11px", fill: "currentColor" }}
                className="text-gray-600 dark:text-gray-300"
                formatter={(v: unknown) =>
                  metric === "calls"
                    ? Number(v).toLocaleString()
                    : `${Number(v).toFixed(1)}%`
                }
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

interface TooltipPayload {
  payload: AgentRow;
}

function LeaderboardTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  metric: Metric;
}) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-3 py-2 rounded-lg shadow-xl">
      <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1">{r.name}</p>
      <p className="text-xs text-gray-500">
        {r.totalCalls.toLocaleString()} calls · {r.xferCount.toLocaleString()} transfers
      </p>
      <p className="text-xs font-semibold" style={{ color: metric === "calls" ? BAR_COLOR : RATE_COLOR }}>
        Transfer rate {r.transferRate.toFixed(1)}%
      </p>
    </div>
  );
}
