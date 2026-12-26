import { useMemo } from "react";
import { Phone, PhoneForwarded, Trophy, Users, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import type { DispositionGraph } from "@/utils/transformGraphData";
import {
  aggregateAgentReport,
  totalsSparkline,
  dispoSparkline,
  type AggregatedTotals,
} from "@/utils/dispositionMeta";
import type { AgentReportRow } from "@/utils/transformAgentData";
import Sparkline from "./Sparkline";

// Headline summary row. Complements (does not replace) the existing Stats cards:
// these are DERIVED metrics (rates, leader, agent count) with an in-period
// trend sparkline, so an operator gets the story before reading any number.

// Direction of a series: mean of its 2nd half vs its 1st half. Labelled as a
// within-period movement, NOT a prior-period comparison (we don't fetch that).
function trendOf(values: number[]): { dir: "up" | "down" | "flat"; delta: number } {
  if (!values || values.length < 4) return { dir: "flat", delta: 0 };
  const mid = Math.floor(values.length / 2);
  const mean = (arr: number[]) =>
    arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
  const first = mean(values.slice(0, mid));
  const second = mean(values.slice(mid));
  const delta = second - first;
  if (Math.abs(delta) < Math.max(0.5, first * 0.03)) return { dir: "flat", delta };
  return { dir: delta > 0 ? "up" : "down", delta };
}

function TrendBadge({ dir }: { dir: "up" | "down" | "flat" }) {
  const map = {
    up: { Icon: ArrowUpRight, cls: "text-emerald-600 dark:text-emerald-400" },
    down: { Icon: ArrowDownRight, cls: "text-rose-600 dark:text-rose-400" },
    flat: { Icon: Minus, cls: "text-gray-400" },
  } as const;
  const { Icon, cls } = map[dir];
  return <Icon className={`h-4 w-4 ${cls}`} aria-hidden />;
}

interface KpiCardProps {
  label: string;
  value: string;
  sub?: string;
  icon: React.ElementType;
  color: string;
  spark?: number[];
  trendDir?: "up" | "down" | "flat";
}

function KpiCard({ label, value, sub, icon: Icon, color, spark, trendDir }: KpiCardProps) {
  return (
    <div className="relative rounded-xl bg-white dark:bg-sidebar border border-gray-200 dark:border-gray-800 shadow-sm p-4 overflow-hidden min-w-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center justify-center h-7 w-7 rounded-lg shrink-0"
              style={{ backgroundColor: `${color}1a`, color }}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate">
              {label}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">
              {value}
            </span>
            {trendDir && <TrendBadge dir={trendDir} />}
          </div>
          {sub && (
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 truncate">{sub}</p>
          )}
        </div>
      </div>
      {spark && spark.length > 1 && (
        <div className="mt-2 -mb-1 -mr-1 flex justify-end">
          <Sparkline values={spark} color={color} />
        </div>
      )}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl bg-white dark:bg-sidebar border border-gray-200 dark:border-gray-800 shadow-sm p-4 animate-pulse">
      <div className="h-7 w-7 rounded-lg bg-gray-200 dark:bg-gray-700" />
      <div className="mt-3 h-6 w-24 rounded bg-gray-200 dark:bg-gray-700" />
      <div className="mt-2 h-3 w-16 rounded bg-gray-100 dark:bg-gray-800" />
    </div>
  );
}

export default function KpiHero({
  agentReport,
  series,
  isLoading,
}: {
  agentReport: AgentReportRow[];
  series: DispositionGraph[];
  isLoading: boolean;
}) {
  const totals: AggregatedTotals = useMemo(
    () => aggregateAgentReport(agentReport ?? []),
    [agentReport]
  );

  const volumeSpark = useMemo(() => totalsSparkline(series ?? []), [series]);
  const xferSpark = useMemo(() => dispoSparkline(series ?? [], "xfer"), [series]);

  if (isLoading && (!agentReport || agentReport.length === 0)) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    );
  }

  const volTrend = trendOf(volumeSpark);
  const xferTrend = trendOf(xferSpark);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <KpiCard
        label="Total Calls"
        value={totals.totalCalls.toLocaleString()}
        sub={`${totals.agentCount} agent${totals.agentCount === 1 ? "" : "s"} active`}
        icon={Phone}
        color="#3b82f6"
        spark={volumeSpark}
        trendDir={volTrend.dir}
      />
      <KpiCard
        label="Transfer Rate"
        value={`${totals.transferRate.toFixed(1)}%`}
        sub={`${(totals.perDisposition.find((d) => d.key === "xfer")?.count ?? 0).toLocaleString()} transfers`}
        icon={PhoneForwarded}
        color="#f97316"
        spark={xferSpark}
        trendDir={xferTrend.dir}
      />
      <KpiCard
        label="Top Disposition"
        value={totals.topDisposition ? totals.topDisposition.label : "—"}
        sub={
          totals.topDisposition
            ? `${totals.topDisposition.count.toLocaleString()} (${totals.topDisposition.pct.toFixed(1)}%)`
            : "No data"
        }
        icon={Trophy}
        color={totals.topDisposition?.color ?? "#8b5cf6"}
      />
      <KpiCard
        label="Active Agents"
        value={totals.agentCount.toLocaleString()}
        sub={
          totals.agentCount > 0
            ? `${Math.round(totals.totalCalls / totals.agentCount).toLocaleString()} calls/agent avg`
            : "No agents"
        }
        icon={Users}
        color="#06b6d4"
      />
    </div>
  );
}
