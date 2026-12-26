import { useMemo } from "react";
import type { AgentReportRow } from "@/utils/transformAgentData";
import type { DispositionGraph } from "@/utils/transformGraphData";
import { aggregateAgentReport } from "@/utils/dispositionMeta";
import KpiHero from "./KpiHero";
import DispositionDonut from "./DispositionDonut";
import DispositionRankBar from "./DispositionRankBar";
import VolumeOverTimeChart from "./VolumeOverTimeChart";
import AgentLeaderboard from "./AgentLeaderboard";

// Graphical analytics layer that sits above the existing tables. Everything is
// derived from the already-fetched agent report + disposition time-series, so
// there are no extra network calls. When nothing is selected, both inputs are
// empty and each card shows its own empty state.
export default function AnalyticsSection({
  agentReport,
  dispositionSeries,
  agentLoading,
  chartLoading,
}: {
  agentReport: AgentReportRow[];
  dispositionSeries: DispositionGraph[];
  agentLoading: boolean;
  chartLoading: boolean;
}) {
  const totals = useMemo(
    () => aggregateAgentReport(agentReport ?? []),
    [agentReport]
  );

  return (
    <section className="flex flex-col gap-3 sm:gap-4">
      <KpiHero
        agentReport={agentReport}
        series={dispositionSeries}
        isLoading={agentLoading}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        <DispositionDonut totals={totals} isLoading={agentLoading} />
        <DispositionRankBar totals={totals} isLoading={agentLoading} />
      </div>

      <VolumeOverTimeChart series={dispositionSeries} isLoading={chartLoading} />

      <AgentLeaderboard agentReport={agentReport} isLoading={agentLoading} />
    </section>
  );
}
