// components/dashboard/DashboardContent.tsx
import { useState, useEffect, useCallback, useMemo, type ReactNode } from "react";
import { useRouter } from "next/router";
import dynamic from "next/dynamic";
import { Reorder } from "framer-motion";
import { RotateCcw } from "lucide-react";
import { CallRecord } from "@/types/callRecord";
import { useDashboardData } from "@/hooks/useDashboardData";
import { useSectionOrder } from "@/hooks/useSectionOrder";
import DashboardHeader from "./DashboardHeader";
import SortableSection from "./SortableSection";
import Stats from "./Stats";
import DispositionChart from "./DispositionChart";
import { exportDispositionCSV } from "@/utils/csvExport";
import { useSession } from "next-auth/react";

const CallDataTable = dynamic(() => import("./CallDataTable"), { ssr: false });
const AgentDispositionReport = dynamic(
  () => import("./AgentDispositionReport"),
  {
    ssr: false,
  }
);
const AgentDispositionLast7Days = dynamic(
  () => import("./AgentDispositionLast7Days"),
  {
    ssr: false,
  }
);
const AllClientsAgentReport = dynamic(
  () => import("./AllClientsAgentReport"),
  {
    ssr: false,
  }
);
const AnalyticsSection = dynamic(
  () => import("./analytics/AnalyticsSection"),
  { ssr: false }
);

interface DashboardContentProps {
  userId: string | undefined;
}

export default function DashboardContent({ userId }: DashboardContentProps) {
  const router = useRouter();
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [showInactiveClients, setShowInactiveClients] = useState(false);
  const { data: session } = useSession();
  const role = session?.user?.role;
  const canToggleInactive = role === "admin" || role === "superAdmin";

  const [dateRange, setDateRange] = useState(() => {
    const now = new Date();
    const from = new Date(now);
    from.setHours(from.getHours() - 1);
    return { from, to: now };
  });
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshInterval, setRefreshInterval] = useState(0.5);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [previousCallRecords, setPreviousCallRecords] = useState<CallRecord[]>(
    []
  );
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10 });
  const [serverSearchTerm, setServerSearchTerm] = useState("");
  const [searchType, setSearchType] = useState<
    "call_id" | "caller_id" | "user_id"
  >("caller_id");
  const [globalSearchTerm, setGlobalSearchTerm] = useState("");
  const [clientWise, setClientWise] = useState(true);
  const [showLast7Days, setShowLast7Days] = useState(false);
  const [exportingDisposition, setExportingDisposition] = useState<string | null>(null);
  const [isAgentReportExpanded, setIsAgentReportExpanded] = useState(true);

  const [isAllClientsReportExpanded, setIsAllClientsReportExpanded] = useState(false);

  const { data, isLoading, utcDateRange, queries } = useDashboardData({
    userId,
    selectedClientIds,
    dateRange,
    pagination,
    serverSearchTerm,
    searchType,
    globalSearchTerm,
    clientWise,
    fetchLast7Days: showLast7Days,
    showAllClients: isAllClientsReportExpanded
  });


  // Auto-refresh effect
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      setDateRange((prev) => ({ ...prev, to: new Date() }));
      setLastUpdated(new Date());
    }, refreshInterval * 60 * 1000);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval]);

  // Reset pagination when search term changes
  useEffect(() => {
    setPagination((prev) => ({ ...prev, page: 1 }));
  }, [serverSearchTerm, searchType, globalSearchTerm, clientWise, dateRange]);
  // Cache previous call records
  useEffect(() => {
    if (data.callRecords.length > 0) {
      setPreviousCallRecords(data.callRecords);
    }
  }, [data.callRecords]);

  // Clients visible in the selector: everyone sees active clients; only
  // admins/superAdmins can reveal inactive ones via the checkbox. When the
  // is_active flag is absent (older API responses) treat the client as active.
  const visibleClients = useMemo(() => {
    const list = data.clients ?? [];
    if (canToggleInactive && showInactiveClients) return list;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return list.filter((c: any) => c.is_active !== false);
  }, [data.clients, canToggleInactive, showInactiveClients]);

  // client_id -> name, for the table's client column when several are selected.
  const clientNameMap = useMemo(() => {
    const m: Record<string, string> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (data.clients ?? []).forEach((c: any) => {
      m[String(c.client_id)] = c.name;
    });
    return m;
  }, [data.clients]);

  // Show a client column once more than one client is in view (either several
  // selected, or "Client Wise" OFF which queries every client).
  const showClientColumn = selectedClientIds.length > 1 || !clientWise;

  // No client is selected by default — the user picks one (or several) from the
  // multi-select. Every query in useDashboardData is gated on having a
  // selection, so an empty selection simply shows an empty dashboard.

  // Deep link from the notification bell: `/?call_id=123` seeds a call_id
  // search so the table lands on exactly that call (the get_client_data
  // procedure ignores the date range when a call_id is set).
  useEffect(() => {
    if (!router.isReady) return;
    const cid = router.query.call_id;
    if (typeof cid === "string" && cid) {
      setSearchType("call_id");
      setServerSearchTerm(cid);
    }
  }, [router.isReady, router.query.call_id]);

  const getTimeAgo = useCallback(() => {
    if (!lastUpdated) return "Never";
    const diffMs = Date.now() - lastUpdated.getTime();
    const diffMin = Math.floor(diffMs / 1000 / 60);
    return diffMin === 0
      ? "Just now"
      : `${diffMin} minute${diffMin > 1 ? "s" : ""} ago`;
  }, [lastUpdated]);

  const handleStatWiseDisposition = useCallback(
    async (disposition: string, count: number) => {
      if (selectedClientIds.length === 0) {
        console.error("At least one client is required for export");
        return;
      }

      setExportingDisposition(disposition);
      try {
        // Prepare the payload
        const payload: Record<string, unknown> = {
          client_ids: selectedClientIds,
          from_date: utcDateRange.from,
          to_date: utcDateRange.to,
          page: 1,
          num_of_records: count || 100000,
        };

        // For specific dispositions, use search_term to filter at database level
        // For "totalCalls", don't pass search_term to get all records
        if (disposition.toLowerCase() !== 'totalcalls') {
          payload.search_term = disposition.toUpperCase();
        }

        // Fetch records filtered by disposition using search_term
        const response = await fetch("/api/fetchCallRecords", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          throw new Error("Failed to fetch records for export");
        }

        const result = await response.json();
        const allRecords = result.callRecords?.rows?.[0]?.get_client_data_paginated?.data ?? [];

        // Export the records (already filtered by search_term)
        exportDispositionCSV({
          callRecords: allRecords,
          disposition,
          utcDateRange,
          role: session?.user?.role || "user",
        });
      } catch (error) {
        console.error("Error exporting disposition data:", error);
        alert("Failed to export data. Please try again.");
      } finally {
        setExportingDisposition(null);
      }
    },
    [selectedClientIds, utcDateRange, session?.user?.role]
  );

  // if (error) {
  //   return (
  //     <div className="flex items-center justify-center h-screen">
  //       <div className="text-center">
  //       </div>
  //     </div>
  //   );
  // }

  const isAdmin = role === "admin";

  // Fixed default order of the reorderable content sections. Admin-only
  // sections are appended so they only ever appear for admins; useSectionOrder
  // reconciles a saved preference against this list.
  const availableIds = useMemo(
    () =>
      isAdmin
        ? [
            "stats",
            "analytics",
            "dispositionChart",
            "callTable",
            "agentReport",
            "allClientsReport",
            "last7Days",
          ]
        : ["stats", "analytics", "dispositionChart", "callTable", "agentReport"],
    [isAdmin]
  );

  const { orderedIds, setOrderedIds, moveToTop, move, reset, isCustom } =
    useSectionOrder(availableIds);

  // Section id -> its label (for a11y/controls) and rendered node. Built fresh
  // each render so every section sees current data; the control bar lives in
  // DashboardHeader (pinned) and is not part of the reorderable set.
  const sectionNodes: Record<string, { label: string; node: ReactNode }> = {
    stats: {
      label: "Statistics",
      node: (
        <Stats
          onClick={handleStatWiseDisposition}
          agentReport={data.agentReport ?? []}
          isLoading={queries.agentReport.isLoading}
          exportingDisposition={exportingDisposition}
        />
      ),
    },
    analytics: {
      label: "Analytics",
      node: (
        <AnalyticsSection
          agentReport={data.agentReport ?? []}
          dispositionSeries={data.dispositionChartData ?? []}
          agentLoading={queries.agentReport.isLoading}
          chartLoading={queries.chartData.isLoading}
        />
      ),
    },
    dispositionChart: {
      label: "Disposition Trend",
      node: (
        <DispositionChart
          dispositionChartData={data.dispositionChartData ?? []}
          isLoading={queries.chartData.isLoading}
        />
      ),
    },
    callTable: {
      label: "Call Records",
      node: (
        <CallDataTable
          callRecords={
            queries.callData.isLoading && previousCallRecords.length > 0
              ? previousCallRecords
              : data.callRecords
          }
          isLoading={queries.callData.isLoading}
          utcDateRange={utcDateRange}
          pagination={pagination}
          onPaginationChange={setPagination}
          totalRecords={data.paginationMeta?.total_records || 0}
          serverSearchTerm={serverSearchTerm}
          onServerSearchChange={setServerSearchTerm}
          searchType={searchType}
          onSearchTypeChange={setSearchType}
          globalSearchTerm={globalSearchTerm}
          onGlobalSearchChange={setGlobalSearchTerm}
          clientWise={clientWise}
          onClientWiseChange={setClientWise}
          clientNameMap={clientNameMap}
          showClientColumn={showClientColumn}
        />
      ),
    },
    agentReport: {
      label: "Agent Report",
      node: (
        <AgentDispositionReport
          agentReport={data.agentReport ?? []}
          isLoading={queries.agentReport.isLoading}
          isExpanded={isAgentReportExpanded}
          onToggle={() => setIsAgentReportExpanded(!isAgentReportExpanded)}
        />
      ),
    },
  };

  if (isAdmin) {
    sectionNodes.allClientsReport = {
      label: "All Clients Report",
      node: (
        <AllClientsAgentReport
          agentReport={data.allClientsAgentReport ?? []}
          clients={data.clients ?? []}
          isLoading={queries.allClientsAgentReport.isLoading}
          isExpanded={isAllClientsReportExpanded}
          onToggle={() =>
            setIsAllClientsReportExpanded(!isAllClientsReportExpanded)
          }
        />
      ),
    };
    sectionNodes.last7Days = {
      label: "Agent Report · Last 7 Days",
      node: (
        <AgentDispositionLast7Days
          data={data.last7DaysDisposition ?? []}
          isLoading={queries.last7DaysDisposition.isLoading}
          isExpanded={showLast7Days}
          onToggle={() => setShowLast7Days(!showLast7Days)}
        />
      ),
    };
  }

  return (
    <div className="flex flex-1 flex-col gap-3 sm:gap-4 p-2 sm:p-4 pt-0 min-w-0">
      <DashboardHeader
        clients={visibleClients}
        selectedClientIds={selectedClientIds}
        onClientChange={setSelectedClientIds}
        showInactiveClients={showInactiveClients}
        onShowInactiveChange={setShowInactiveClients}
        canToggleInactive={canToggleInactive}
        dateRange={dateRange}
        onDateChange={setDateRange}
        autoRefresh={autoRefresh}
        setAutoRefresh={setAutoRefresh}
        refreshInterval={refreshInterval}
        setRefreshInterval={setRefreshInterval}
        setLastUpdated={setLastUpdated}
        getTimeAgo={getTimeAgo}
        isLoading={isLoading}
      />

      {/* Layout controls: a subtle hint plus a reset that only appears once the
          user has customised the order. */}
      <div className="flex items-center justify-between gap-2 min-h-[1.25rem] -mb-1">
        <p className="hidden sm:block text-xs text-gray-400 dark:text-gray-500">
          Hover a section and use the grip to drag, or the arrows to reorder.
        </p>
        {isCustom && (
          <button
            type="button"
            onClick={reset}
            className="ml-auto inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            title="Restore the default section order"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset layout
          </button>
        )}
      </div>

      <Reorder.Group
        as="div"
        axis="y"
        values={orderedIds}
        onReorder={setOrderedIds}
        className="flex flex-col gap-4 sm:gap-6 list-none"
      >
        {orderedIds.map((id, i) => {
          const section = sectionNodes[id];
          if (!section) return null;
          return (
            <SortableSection
              key={id}
              id={id}
              label={section.label}
              isFirst={i === 0}
              isLast={i === orderedIds.length - 1}
              onMoveUp={() => move(id, -1)}
              onMoveDown={() => move(id, 1)}
              onMoveToTop={() => moveToTop(id)}
            >
              {section.node}
            </SortableSection>
          );
        })}
      </Reorder.Group>
    </div>
  );
}
