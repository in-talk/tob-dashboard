// hooks/useDashboardData.ts
import { useMemo, useCallback } from "react";
import useSWR from "swr";
import { useTimezone } from "@/context/TimezoneContext";
import { getUTCDateRange } from "@/utils/timezone";
import { transformAgentData } from "@/utils/transformAgentData";
import { transformGraphData } from "@/utils/transformGraphData";
import { mergeGraphData } from "@/utils/mergeGraphData";
import { useClients } from "./useClients";
import { Client } from "@/types/client";

interface UseDashboardDataProps {
  userId: string | undefined;
  selectedClientIds: string[];
  dateRange: { from: Date; to: Date };
  pagination: { page: number; pageSize: number };
  serverSearchTerm?: string;
  searchType?: "call_id" | "caller_id" | "user_id";
  globalSearchTerm?: string;
  clientWise?: boolean;
  fetchLast7Days?: boolean;
  showAllClients?: boolean;
}

interface CallRecordsPayload {
  [key: string]: unknown;
  client_ids: string[];
  page: number;
  num_of_records: number;
  from_date?: Date | string | null;
  to_date?: Date | string | null;
  search_term?: string | null;
  call_id?: string | null;
  caller_id?: string | null;
  user_id?: string | null;
}

export function useDashboardData({
  userId,
  selectedClientIds,
  dateRange,
  pagination,
  serverSearchTerm,
  searchType = "caller_id",
  globalSearchTerm,
  clientWise = true,
  fetchLast7Days = false,
  showAllClients = false,
}: UseDashboardDataProps) {
  const { timezone } = useTimezone();

  // Use the new hook for clients
  const { clients, isLoading: isClientsLoading, error: clientsError } = useClients(userId);

  const hasSelection = selectedClientIds.length > 0;
  const primaryClientId = selectedClientIds[0] ?? null;
  const clientKey = selectedClientIds.join(",");

  const utcDateRange = useMemo(
    () => getUTCDateRange(dateRange.from, dateRange.to, timezone),
    [dateRange.from, dateRange.to, timezone]
  );

  const postFetcher = useCallback(
    (url: string, body: Record<string, unknown>) =>
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then((res) => {
        if (!res.ok) throw new Error("Failed to fetch");
        return res.json();
      }),
    []
  );

  // Generate SWR keys
  const keys = useMemo(
    () => ({
      chart:
        hasSelection && utcDateRange
          ? `chart-${clientKey}-${utcDateRange.from}-${utcDateRange.to}`
          : null,
      call:
        hasSelection && utcDateRange
          ? `call-${clientWise ? clientKey : 'all'}-${serverSearchTerm ? 'spec-' + serverSearchTerm + '-' + searchType : 'glob-' + (globalSearchTerm || 'none') + '-' + utcDateRange.from + '-' + utcDateRange.to}-${pagination.page}-${pagination.pageSize}`
          : null,
      agent:
        hasSelection && utcDateRange
          ? `agent-${clientKey}-${utcDateRange.from}-${utcDateRange.to}`
          : null,
      allClientsAgent:
        showAllClients && clients && clients.length > 0 && utcDateRange
          ? `all-clients-agent-${utcDateRange.from}-${utcDateRange.to}-${clients.map((c: Client) => c.client_id).join(',')}`
          : null,
    }),
    [hasSelection, clientKey, utcDateRange, pagination, serverSearchTerm, searchType, globalSearchTerm, clientWise, showAllClients, clients]
  );

  const chartDataQuery = useSWR(
    keys.chart,
    async () => {
      // Fetch each selected client's disposition series and merge them into
      // one weighted series (percentages weighted by each slot's call volume).
      const results = await Promise.all(
        selectedClientIds.map((cid) =>
          postFetcher("/api/fetchDispositionGraphData", {
            client_id: cid,
            from_date: utcDateRange.from,
            to_date: utcDateRange.to,
            timezone,
          })
        )
      );
      return { graphData: mergeGraphData(results.map((r) => r?.graphData ?? [])) };
    },
    { revalidateOnFocus: false, revalidateOnReconnect: true }
  );

  const callDataQuery = useSWR(
    keys.call,
    () => {
      const payload: CallRecordsPayload = {
        // clientWise OFF (admins only) => empty array => all clients
        client_ids: clientWise ? selectedClientIds : [],
        page: pagination.page,
        num_of_records: pagination.pageSize,
      };

      // Priority 1: Specific Search (Caller ID / Call ID) - Ignores Date Range
      if (serverSearchTerm) {
        payload.from_date = null;
        payload.to_date = null;
        payload.search_term = null;
        payload.call_id = null;
        payload.caller_id = null;
        payload.user_id = null;
        if (searchType === "call_id") {
          payload.call_id = serverSearchTerm;
        } else if (searchType === "user_id") {
          payload.user_id = serverSearchTerm;
        } else {
          payload.caller_id = serverSearchTerm;
        }
      }
      // Priority 2: Global Search or No Search - Respects Date Range
      else {
        payload.from_date = utcDateRange.from;
        payload.to_date = utcDateRange.to;
        payload.call_id = null;
        payload.caller_id = null;
        payload.user_id = null;
        payload.search_term = globalSearchTerm || null;
      }

      return postFetcher("/api/fetchCallRecords", payload);
    },
    { revalidateOnFocus: false, revalidateOnReconnect: true }
  );

  const agentReportQuery = useSWR(
    keys.agent,
    () =>
      postFetcher("/api/fetchAgentReport", {
        client_ids: selectedClientIds,
        from_date: utcDateRange.from,
        to_date: utcDateRange.to,
      }),
    { revalidateOnFocus: false, revalidateOnReconnect: true }
  );

  const allClientsAgentReportQuery = useSWR(
    keys.allClientsAgent,
    () =>
      postFetcher("/api/fetchAgentReport", {
        client_ids: clients?.map((c: Client) => c.client_id),
        from_date: utcDateRange.from,
        to_date: utcDateRange.to,
      }),
    { revalidateOnFocus: false, revalidateOnReconnect: true }
  );

  const last7DaysQuery = useSWR(
    primaryClientId && fetchLast7Days ? ["/api/fetchAgentDispositionLast7Days", primaryClientId] : null,
    ([url, cid]: [string, string]) =>
      postFetcher(url, {
        client_id: cid,
      }),
    { revalidateOnFocus: false, revalidateOnReconnect: true }
  );

  // Transform and memoize data
  const data = useMemo(
    () => ({
      clients: clients,
      callRecords: callDataQuery.data?.callRecords?.rows?.[0].get_client_data_paginated?.data ?? [],
      paginationMeta: callDataQuery.data?.callRecords?.rows?.[0].get_client_data_paginated?.meta,
      dispositionChartData: transformGraphData(
        chartDataQuery.data?.graphData ?? []
      ),
      agentReport: transformAgentData(
        agentReportQuery.data?.agentRecords ?? []
      ),
      allClientsAgentReport: transformAgentData(
        allClientsAgentReportQuery.data?.agentRecords ?? []
      ),
      last7DaysDisposition: last7DaysQuery.data?.last7DaysData ?? [],
    }),
    [
      clients,
      callDataQuery.data,
      chartDataQuery.data,
      agentReportQuery.data,
      allClientsAgentReportQuery.data,
      last7DaysQuery.data,
    ]
  );

  // Combined loading state
  const isLoading =
    isClientsLoading ||
    chartDataQuery.isLoading ||
    callDataQuery.isLoading ||
    agentReportQuery.isLoading ||
    last7DaysQuery.isLoading ||
    (showAllClients && allClientsAgentReportQuery.isLoading);

  // Combined error state
  const error =
    clientsError ||
    chartDataQuery.error ||
    callDataQuery.error ||
    agentReportQuery.error ||
    last7DaysQuery.error ||
    allClientsAgentReportQuery.error;

  return {
    data,
    isLoading,
    error,
    utcDateRange,
    queries: {
      chartData: chartDataQuery,
      callData: callDataQuery,
      agentReport: agentReportQuery,
      allClientsAgentReport: allClientsAgentReportQuery,
      last7DaysDisposition: last7DaysQuery,
    },
  };
}
