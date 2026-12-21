import React, { useMemo, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";

interface ClientOption {
  name: string;
  client_id: string;
  is_active?: boolean;
}

interface MultiClientSelectorProps {
  clients: ClientOption[];
  selectedClientIds: string[];
  onChange: (ids: string[]) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}

function MultiClientSelector({
  clients,
  selectedClientIds,
  onChange,
  label = "Clients",
  placeholder = "Choose clients...",
  disabled = false,
}: MultiClientSelectorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selectedSet = useMemo(
    () => new Set(selectedClientIds),
    [selectedClientIds]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => c.name?.toLowerCase().includes(q));
  }, [clients, search]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedSet.has(c.client_id));

  const toggle = (id: string) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(Array.from(next));
  };

  const toggleAllFiltered = () => {
    const next = new Set(selectedSet);
    if (allFilteredSelected) {
      filtered.forEach((c) => next.delete(c.client_id));
    } else {
      filtered.forEach((c) => next.add(c.client_id));
    }
    onChange(Array.from(next));
  };

  const clearAll = () => onChange([]);

  const triggerText = useMemo(() => {
    if (selectedClientIds.length === 0) return placeholder;
    if (selectedClientIds.length === 1) {
      const c = clients.find((x) => x.client_id === selectedClientIds[0]);
      return c?.name ?? "1 client selected";
    }
    return `${selectedClientIds.length} clients selected`;
  }, [selectedClientIds, clients, placeholder]);

  return (
    <div className="flex items-center gap-4 flex-wrap py-2">
      <label className="text-sm font-medium">{label}</label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className="flex w-full sm:w-[300px] items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              className={
                selectedClientIds.length === 0
                  ? "text-muted-foreground truncate"
                  : "truncate"
              }
            >
              {triggerText}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[300px] p-0" align="start">
          <div className="flex items-center border-b px-3">
            <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clients..."
              className="flex h-9 w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="opacity-50 hover:opacity-100"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between border-b px-3 py-2 text-xs">
            <button
              type="button"
              onClick={toggleAllFiltered}
              className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              disabled={filtered.length === 0}
            >
              {allFilteredSelected ? "Unselect all" : "Select all"}
              {search ? " (filtered)" : ""}
            </button>
            <span className="text-muted-foreground">
              {selectedClientIds.length} selected
            </span>
            <button
              type="button"
              onClick={clearAll}
              className="font-medium text-gray-500 hover:underline"
              disabled={selectedClientIds.length === 0}
            >
              Clear
            </button>
          </div>

          <div className="max-h-[260px] overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                No clients found
              </div>
            ) : (
              filtered.map((c) => {
                const checked = selectedSet.has(c.client_id);
                return (
                  <button
                    type="button"
                    key={c.client_id}
                    onClick={() => toggle(c.client_id)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-gray-300 dark:border-gray-600"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate">{c.name}</span>
                    {c.is_active === false && (
                      <span className="ml-auto shrink-0 rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                        inactive
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export default MultiClientSelector;
