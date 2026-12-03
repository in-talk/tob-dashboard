"use client";

// Label Tables management for the GEN / auto campaign (80000).
//
// An admin creates one label table per vertical (e.g. labels_80000_warranty),
// either empty or by copying an existing table's labels, then links it to a
// client on the client form. The table name flows through to the brain
// (label_table_name) and node-agi audio path unchanged.
import React, { useMemo, useState } from "react";
import useSWR, { mutate } from "swr";
import { GetServerSideProps } from "next";
import Link from "next/link";
import { Database, Plus, Pencil, RefreshCw } from "lucide-react";

import { withAuth } from "@/utils/auth";
import { fetcher } from "@/utils/fetcher";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/Select";

const GEN_CODE = 80000;
const GEN_PREFIX = `labels_${GEN_CODE}_`;
const SLUG_RE = /^[a-z0-9][a-z0-9_]*$/;
const EMPTY = "__empty__"; // Select can't use "" as an item value.

type TablesResponse = { ok: boolean; tables: string[] };

function LabelTables() {
  const { data, error, isLoading } = useSWR<TablesResponse>(
    "/api/label-tables",
    fetcher,
    { revalidateOnFocus: false }
  );

  const allTables = useMemo(() => data?.tables ?? [], [data]);
  const genTables = useMemo(
    () => allTables.filter((t) => t.startsWith(GEN_PREFIX)),
    [allTables]
  );

  const [slug, setSlug] = useState("");
  const [copyFrom, setCopyFrom] = useState<string>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState<string | null>(null);

  const handleResetCache = async (name: string) => {
    setResetting(name);
    try {
      const res = await fetch("/api/label-tables/reset-cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const result = await res.json();
      if (!res.ok || result?.status !== "ok") {
        toast({
          variant: "destructive",
          description: result?.error || "Failed to reset cache",
        });
        return;
      }
      const loaded = result?.loaded?.[name];
      toast({
        variant: "success",
        description:
          typeof loaded === "number"
            ? `Reloaded ${name} (${loaded} labels) in the brain.`
            : `Reloaded ${name} in the brain.`,
      });
    } catch (err) {
      console.error("Reset cache failed:", err);
      toast({ variant: "destructive", description: "Something went wrong" });
    } finally {
      setResetting(null);
    }
  };

  const slugValid = SLUG_RE.test(slug);
  const fullName = `${GEN_PREFIX}${slug}`;
  const nameTaken = genTables.includes(fullName);

  const handleCreate = async () => {
    if (!slugValid || nameTaken) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/label-tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fullName,
          copyFrom: copyFrom === EMPTY ? undefined : copyFrom,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        toast({
          variant: "destructive",
          description: result.error || "Failed to create label table",
        });
        return;
      }
      toast({
        variant: "success",
        description:
          result.copiedFrom != null
            ? `Created ${result.name} (copied ${result.documents} labels from ${result.copiedFrom})`
            : `Created ${result.name} (empty)`,
      });
      setSlug("");
      setCopyFrom(EMPTY);
      mutate("/api/label-tables");
    } catch (err) {
      console.error("Create label table failed:", err);
      toast({ variant: "destructive", description: "Something went wrong" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="px-3 sm:px-6 py-4">
      <div className="flex items-center gap-2 mb-1">
        <Database className="h-5 w-5 text-primary" />
        <h1 className="text-xl font-semibold">Label Tables — GEN / Auto campaign</h1>
      </div>
      <p className="text-sm text-muted-foreground mb-5">
        Create a Mongo label table per vertical (code {GEN_CODE}). Link it to a
        client on the client form; the brain fetches it at runtime and audio is
        served from <code>campaign-{GEN_CODE}_&lt;slug&gt;/…</code>.
      </p>

      {/* Create form */}
      <div className="bg-gray-100 dark:bg-sidebar rounded-xl border p-4 sm:p-6 shadow-sm mb-6">
        <h2 className="text-sm font-semibold text-foreground/80 border-b pb-1.5 mb-4">
          Create a table
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-4 items-end">
          <div>
            <label className="text-sm font-medium">Table name</label>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm text-muted-foreground whitespace-nowrap">
                {GEN_PREFIX}
              </span>
              <Input
                placeholder="warranty"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().trim())}
              />
            </div>
            {slug && !slugValid && (
              <p className="text-xs text-red-600 mt-1">
                Use lowercase letters, digits and underscores (start with a
                letter or digit).
              </p>
            )}
            {slugValid && nameTaken && (
              <p className="text-xs text-red-600 mt-1">
                {fullName} already exists.
              </p>
            )}
          </div>

          <div>
            <label className="text-sm font-medium">Copy labels from</label>
            <Select value={copyFrom} onValueChange={setCopyFrom}>
              <SelectTrigger className="w-full mt-1">
                <SelectValue placeholder="Empty table" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EMPTY}>Empty table (no labels)</SelectItem>
                {allTables.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            onClick={handleCreate}
            disabled={!slugValid || nameTaken || submitting}
            className="gap-1"
          >
            <Plus className="h-4 w-4" />
            {submitting ? "Creating…" : "Create"}
          </Button>
        </div>
      </div>

      {/* Existing GEN tables */}
      <div className="bg-gray-100 dark:bg-sidebar rounded-xl border p-4 sm:p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground/80 border-b pb-1.5 mb-4">
          Existing tables ({genTables.length})
        </h2>
        {error && <div className="text-sm text-red-600">Failed to load tables.</div>}
        {isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}
        {!isLoading && !error && genTables.length === 0 && (
          <div className="text-sm text-muted-foreground">
            No tables yet. Create one above.
          </div>
        )}
        <ul className="divide-y">
          {genTables.map((t) => (
            <li
              key={t}
              className="py-2 flex items-center justify-between gap-3"
            >
              <span className="text-sm font-mono">{t}</span>
              <div className="flex items-center gap-3">
                <Link
                  href={`/label_managment?collectionType=${encodeURIComponent(t)}`}
                  className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Manage labels
                </Link>
                <button
                  type="button"
                  onClick={() => handleResetCache(t)}
                  disabled={resetting === t}
                  title="Reload this table in the brain after editing its labels"
                  className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${resetting === t ? "animate-spin" : ""}`}
                  />
                  {resetting === t ? "Resetting…" : "Reset cache"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default LabelTables;

export const getServerSideProps: GetServerSideProps = withAuth(async () => {
  return { props: {} };
}, ["admin"]);
