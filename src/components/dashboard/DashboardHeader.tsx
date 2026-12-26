// components/dashboard/DashboardHeader.tsx
import AutoRefresh from "@/components/ui/autoRefresh";
import MultiClientSelector from "@/components/ui/MultiClientSelector";
import NewDateFilter from "@/components/NewDateFilter";
import NotificationBell from "@/components/dashboard/NotificationBell";

// components/dashboard/DashboardHeader.tsx
interface DashboardHeaderProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  clients: any[];
  selectedClientIds: string[];
  onClientChange: (clientIds: string[]) => void;
  /** Admin/superAdmin only: reveal inactive clients in the selector. */
  showInactiveClients: boolean;
  onShowInactiveChange: (value: boolean) => void;
  canToggleInactive: boolean;
  dateRange: { from: Date; to: Date };
  onDateChange: (range: { from: Date; to: Date }) => void;
  autoRefresh: boolean;
  setAutoRefresh: (value: boolean) => void;
  refreshInterval: number;
  setRefreshInterval: (value: number) => void;
  setLastUpdated: (date: Date) => void;
  getTimeAgo: () => string;
  isLoading: boolean;
}

export default function DashboardHeader({
  clients,
  selectedClientIds,
  onClientChange,
  showInactiveClients,
  onShowInactiveChange,
  canToggleInactive,
  dateRange,
  onDateChange,
  autoRefresh,
  setAutoRefresh,
  refreshInterval,
  setRefreshInterval,
  setLastUpdated,
  getTimeAgo,
  isLoading,
}: DashboardHeaderProps) {
  return (
    <div className="w-full flex flex-wrap items-center gap-x-4 gap-y-2 sticky top-0 z-10 bg-gray-100 dark:bg-sidebar px-3 py-2 rounded-sm">
      <AutoRefresh
        refreshInterval={refreshInterval}
        autoRefresh={autoRefresh}
        setAutoRefresh={setAutoRefresh}
        setRefreshInterval={setRefreshInterval}
        setLastUpdated={setLastUpdated}
        getTimeAgo={getTimeAgo}
        disabled={isLoading}
      />

      {clients.length > 1 && (
        <div className="flex flex-col gap-0.5 min-w-[180px]">
          <MultiClientSelector
            clients={clients}
            selectedClientIds={selectedClientIds}
            onChange={onClientChange}
            label="Select Clients"
            placeholder="Choose clients..."
            disabled={isLoading}
          />
          {canToggleInactive && (
            <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer pl-1">
              <input
                type="checkbox"
                checked={showInactiveClients}
                onChange={(e) => onShowInactiveChange(e.target.checked)}
              />
              Show inactive clients
            </label>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 ml-auto">
        <NewDateFilter
          onDateChange={onDateChange}
          autoRefresh={autoRefresh}
          initialRange={dateRange}
          disabled={isLoading}
        />
        <NotificationBell />
      </div>
    </div>
  );
}
