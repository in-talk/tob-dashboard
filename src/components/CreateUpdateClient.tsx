"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { mutate } from "swr";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Edit, X } from "lucide-react";

import { User } from "@/types/user";
import { Model } from "@/types/model";
import { Campaign } from "@/pages/keyword_finder";
import { createClientData } from "@/constants";
import { FEATURE_FLAGS, normaliseFeatureFlags } from "@/constants/featureFlags";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/Select";
import CustomLoader from "./ui/CustomLoader";
import { toast } from "@/hooks/use-toast";
import { parseIpList } from "@/lib/network/ip";
import { PROVIDERS, PROVIDER_LABELS } from "@/lib/network/types";

const createClientSchema = z.object({
  user_id: z.number({ invalid_type_error: "User is required" }),
  campaign_id: z.number({ invalid_type_error: "Campaign is required" }),
  model: z.number().min(1, "Model is required"),
  version: z.number().min(1, "Version is required"),
  is_active: z.boolean().default(true),
  number_of_lines: z.number().min(1, "Number of lines is required"),
  name: z.string().min(1, "Name is required"),
  description: z.string(),
  updated_by: z.string(),
  vicidial_address: z.string(),
  vicidial_api_user: z.string(),
  vicidial_api_password: z.string(),
  transfer_group_name: z.string(),
  vicidial_transfer_address: z.string(),
  vicidial_transfer_api_user: z.string(),
  vicidial_transfer_api_pass: z.string(),
  vicidial_transfer_user: z.string(),
  vicidial_transfer_address_folder: z.string().default("vicidial"),
  vicidial_address_folder: z.string().default("vicidial"),
  age_limit: z.string().default("40-80"),
  // Optional per-client label collection name. Empty/null -> ai-voice-bot uses
  // the default `labels_<campaign_code>`.
  label_table_name: z.string().nullish(),
  // DID-based transfer: when enabled, node-agi transfers via the DID number
  // over the named peer/trunk instead of the Vicidial flow.
  transfer_using_did: z.boolean().default(false),
  did_number: z.string().nullish(),
  peer_trunk_identifier: z.string().nullish(),
  // Aggressive transfer: skip the "answer questions" rebuttals and fast-track
  // callers toward XFER (from turn 2) unless they clearly decline.
  force_xfer: z.boolean().default(false),
  // Generic per-client feature toggles, stored as {KEY: boolean}. The set of
  // keys is defined by the FEATURE_FLAGS registry; node-agi forwards the JSON
  // as-is and ai-voice-bot reads it via has_flag(...). This stays optional so
  // older rows and newly-created clients without any flags remain valid.
  // Every flag is optional: an untouched checkbox (undefined) or a missing
  // key is stored as false instead of failing validation as "Required".
  feature_flags: z.preprocess(
    (value) => normaliseFeatureFlags(value),
    z.record(z.boolean())
  ).nullish(),
  // Create-only: comma-separated IPs inserted into client_ips once the
  // client exists. Parsed/validated identically on the server.
  ips: z
    .string()
    .nullish()
    .superRefine((value, ctx) => {
      const { invalid } = parseIpList(value);
      if (invalid.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Invalid IP address(es): ${invalid.join(", ")}`,
        });
      }
    }),
  ips_provider: z.enum(PROVIDERS).nullish(),
});

export type CreateClientValues = z.infer<typeof createClientSchema>;

type CreateOrUpdateClientProps = {
  mode?: "create" | "update";
  initialData?: Partial<CreateClientValues>;
  client_id?: string;
  campaigns?: Campaign[];
  users?: User[];
  models?: Model[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  sessionUser?: string;
};


export default function CreateUpdateClient({
  mode = "create",
  initialData,
  client_id,
  campaigns,
  users,
  models,
  open: externalOpen,
  onOpenChange: externalOnOpenChange,
  sessionUser,
}: CreateOrUpdateClientProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isDialogOpen = externalOpen !== undefined ? externalOpen : internalOpen;
  const setDialogOpen = externalOnOpenChange !== undefined ? externalOnOpenChange : setInternalOpen;
  const form = useForm<CreateClientValues>({
    resolver: zodResolver(createClientSchema),
    defaultValues: initialData
      ? { ...initialData, feature_flags: normaliseFeatureFlags(initialData.feature_flags) }
      : {
          is_active: true,
          version: 1,
          model: 1,
          updated_by: sessionUser ?? "",
          feature_flags: normaliseFeatureFlags(null),
        },
  });

  const lastResetData = useRef<string>("");

  useEffect(() => {
    if (isDialogOpen && initialData) {
      const currentDataStr = JSON.stringify(initialData);
      if (currentDataStr !== lastResetData.current) {
        form.reset({
          ...initialData,
          feature_flags: normaliseFeatureFlags(initialData.feature_flags),
          updated_by: sessionUser ?? initialData?.updated_by ?? "",
        });
        lastResetData.current = currentDataStr;
      }
    } else if (!isDialogOpen) {
      lastResetData.current = "";
    }
  }, [isDialogOpen, initialData, form, sessionUser]);

  // Watch campaign_id to filter models
  const watchedCampaignId = useWatch({ control: form.control, name: "campaign_id" });

  const filteredModels = useMemo(() => {
    if (!models || !watchedCampaignId) return [];
    return models.filter(
      (m) => m.campaign_id?.toString() === watchedCampaignId.toString()
    );
  }, [models, watchedCampaignId]);

  // Reset model when campaign changes (only in create mode or when user actively changes)
  const prevCampaignId = useRef<number | undefined>(initialData?.campaign_id);
  useEffect(() => {
    if (watchedCampaignId && watchedCampaignId !== prevCampaignId.current) {
      // Only reset if it's not the initial load with existing data
      if (prevCampaignId.current !== undefined) {
        form.setValue("model", 0);
      }
      prevCampaignId.current = watchedCampaignId;
    }
  }, [watchedCampaignId, form]);

  // GEN / auto campaign (80000): the label table is not a free-text field but
  // a dropdown of the tables created on the Label Tables page. Detect whether
  // the selected campaign is GEN, and load its tables.
  const selectedCampaign = useMemo(
    () =>
      campaigns?.find(
        (c) => c.campaign_id?.toString() === watchedCampaignId?.toString()
      ),
    [campaigns, watchedCampaignId]
  );
  const isGenCampaign = Number(selectedCampaign?.campaign_code) === 80000;

  // Feature flags shown for the currently selected campaign: a flag with
  // `campaignCodes` only appears when that campaign is selected (e.g.
  // GEN_SKIP_STATE -> GEN/80000 only); flags without it show for every campaign.
  const visibleFlags = useMemo(() => {
    const code =
      selectedCampaign?.campaign_code != null
        ? String(selectedCampaign.campaign_code)
        : undefined;
    return FEATURE_FLAGS.filter(
      (f) => !f.campaignCodes || (code != null && f.campaignCodes.includes(code))
    );
  }, [selectedCampaign]);

  const [genTables, setGenTables] = useState<string[]>([]);
  const [genTablesLoading, setGenTablesLoading] = useState(false);
  useEffect(() => {
    if (!isGenCampaign) return;
    let cancelled = false;
    setGenTablesLoading(true);
    fetch("/api/label-tables?campaignCode=80000")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.ok) setGenTables(d.tables ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setGenTablesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isGenCampaign]);

  const onSubmit = async (data: CreateClientValues) => {
    const { ips, ips_provider, ...clientData } = data;
    const payload = {
      ...clientData,
      metadata: {},
      client_id,
      ...(mode === "create" ? { ips, ips_provider } : {}),
    };

    const res = await fetch(`/api/clients/`, {
      method: mode === "update" ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await res.json();

    if (!result.ok) {
      toast({
        variant: "destructive",
        description: result.error || "Something went wrong",
      });
      return;
    }

    toast({
      variant: "success",
      description:
        result.message ||
        (mode === "update"
          ? "Client updated successfully"
          : createClientData.message.success),
    });

    if (mode === "create") {
      setTimeout(() => {
        toast({
          variant: "default",
          title: "⚠️ Assign Agents",
          description:
            "Please assign agents to this client for it to work. Go to Forms → Client Agents to manage assignments.",
          duration: 8000,
        });
      }, 500);
    }

    mutate("/api/clients");

    if (mode === "create") {
      mutate("/api/network/client-ips");
      form.reset();
    }
    setDialogOpen(false);
  };


  return (
    <Dialog open={isDialogOpen} onOpenChange={setDialogOpen}>
      <DialogTrigger asChild>
        <Button>
          <Edit className={`${mode === "update" ? "mr-0" : "mr-2"} h-4 w-4`} />
          {mode === "update" ? "" : createClientData.trigger.button}
        </Button>
      </DialogTrigger>

      <DialogContent
        aria-describedby="Client form"
        className="max-w-[calc(100vw-2rem)] sm:max-w-[900px] max-h-[90vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>
            {mode === "update"
              ? "Update Client"
              : createClientData.dialog.title}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
            {/* ---- Basic details ---- */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground/80 border-b pb-1.5">
                Basic details
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Name</FormLabel>
                      <FormControl>
                        <Input className="!mt-0" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="updated_by"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Updated by</FormLabel>
                      <FormControl>
                        <Input className="!mt-0" {...field} readOnly />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="user_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>User</FormLabel>
                      <FormControl>
                        <Select
                          onValueChange={(val) => field.onChange(Number(val))}
                          value={field.value?.toString() ?? ""}
                        >
                          <SelectTrigger className="w-full !mt-0">
                            <SelectValue placeholder="Select user" />
                          </SelectTrigger>
                          <SelectContent>
                            {users?.map((user) => (
                              <SelectItem key={user.id} value={user.id.toString()}>
                                {user.name} ({user.email})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="campaign_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Campaign</FormLabel>
                      <FormControl>
                        <Select
                          onValueChange={(val) => field.onChange(Number(val))}
                          value={field.value?.toString() ?? ""}
                        >
                          <SelectTrigger className="w-full !mt-0">
                            <SelectValue placeholder="Select campaign" />
                          </SelectTrigger>
                          <SelectContent>
                            {campaigns?.map((campaign) => (
                              <SelectItem
                                key={campaign.campaign_id}
                                value={campaign.campaign_id.toString()}
                              >
                                {campaign.campaign_name}-{campaign.campaign_code}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="model"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Model</FormLabel>
                      <FormControl>
                        <Select
                          onValueChange={(val) => field.onChange(Number(val))}
                          value={field.value ? field.value.toString() : ""}
                        >
                          <SelectTrigger className="w-full !mt-0">
                            <SelectValue
                              placeholder={
                                !watchedCampaignId
                                  ? "Select campaign first"
                                  : filteredModels.length === 0
                                    ? "No models for this campaign"
                                    : "Select model"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {filteredModels.map((model) => (
                              <SelectItem
                                key={model.model_id}
                                value={model.model_number.toString()}
                              >
                                {model.model_name} (#{model.model_number})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="age_limit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Age Limit</FormLabel>
                      <FormControl>
                        <Input
                          className="!mt-0"
                          {...field}
                          value={
                            typeof field.value === "string" ||
                              typeof field.value === "number"
                              ? field.value
                              : ""
                          }
                          onChange={(e) => field.onChange(e.target.value)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {["version", "number_of_lines"].map((fieldName) => (
                  <FormField
                    key={fieldName}
                    control={form.control}
                    name={fieldName as keyof CreateClientValues}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="capitalize">
                          {fieldName.replace(/_/g, " ")}
                        </FormLabel>
                        <FormControl>
                          <Input
                            className="!mt-0"
                            type="number"
                            value={
                              field.value !== undefined && field.value !== null
                                ? String(field.value)
                                : ""
                            }
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value)
                              )
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea className="!mt-0" {...field} rows={3} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </section>

            {/* ---- Options & feature flags ---- */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground/80 border-b pb-1.5">
                Options
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <FormField
                  control={form.control}
                  name="is_active"
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(val) => field.onChange(Boolean(val))}
                        />
                      </FormControl>
                      <FormLabel className="!mt-0">Is Active</FormLabel>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="transfer_using_did"
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(val) => field.onChange(Boolean(val))}
                        />
                      </FormControl>
                      <FormLabel className="!mt-0">Transfer using DID</FormLabel>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="force_xfer"
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(val) => field.onChange(Boolean(val))}
                        />
                      </FormControl>
                      <FormLabel className="!mt-0">
                        Force Transfer (aggressive XFER)
                      </FormLabel>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {visibleFlags.length > 0 && (
                <div className="space-y-3 rounded-md border border-input p-4">
                  <FormLabel className="text-xs uppercase tracking-wide text-muted-foreground">
                    Feature Flags
                  </FormLabel>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {visibleFlags.map((flag) => (
                      <FormField
                        key={flag.key}
                        control={form.control}
                        name={`feature_flags.${flag.key}`}
                        render={({ field }) => (
                          <FormItem className="flex items-start gap-2 space-y-0">
                            <FormControl>
                              <Checkbox
                                className="mt-0.5"
                                checked={Boolean(field.value)}
                                onCheckedChange={(val) =>
                                  field.onChange(Boolean(val))
                                }
                              />
                            </FormControl>
                            <div className="flex flex-col">
                              <FormLabel className="!mt-0">{flag.label}</FormLabel>
                              {flag.description && (
                                <span className="text-xs text-muted-foreground">
                                  {flag.description}
                                </span>
                              )}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* ---- Routing & labels ---- */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground/80 border-b pb-1.5">
                Routing & labels
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <FormField
                  control={form.control}
                  name="label_table_name"
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel>
                        {isGenCampaign
                          ? "Label Table (GEN — required)"
                          : "Label Table Name (optional)"}
                      </FormLabel>
                      <FormControl>
                        {isGenCampaign ? (
                          <Select
                            onValueChange={field.onChange}
                            value={
                              typeof field.value === "string" ? field.value : ""
                            }
                          >
                            <SelectTrigger className="w-full !mt-0">
                              <SelectValue
                                placeholder={
                                  genTablesLoading
                                    ? "Loading tables…"
                                    : genTables.length
                                      ? "Select a label table"
                                      : "No tables yet — create one on the Label Tables page"
                                }
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {genTables.map((t) => (
                                <SelectItem key={t} value={t}>
                                  {t}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            className="!mt-0"
                            placeholder="e.g. labels_{number} confirm from dev team (blank = default labels_<campaign>)"
                            {...field}
                            value={
                              typeof field.value === "string" ? field.value : ""
                            }
                            onChange={(e) => field.onChange(e.target.value)}
                          />
                        )}
                      </FormControl>
                      {isGenCampaign && (
                        <p className="text-xs text-muted-foreground">
                          Pick the Mongo label table for this client. Create or
                          copy tables on the Label Tables page.
                        </p>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="did_number"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>DID Number</FormLabel>
                      <FormControl>
                        <Input
                          className="!mt-0"
                          placeholder="e.g. 18005551234"
                          {...field}
                          value={
                            typeof field.value === "string" ? field.value : ""
                          }
                          onChange={(e) => field.onChange(e.target.value)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="peer_trunk_identifier"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Peer / Trunk Identifier Name</FormLabel>
                      <FormControl>
                        <Input
                          className="!mt-0"
                          placeholder="e.g. my_sip_trunk"
                          {...field}
                          value={
                            typeof field.value === "string" ? field.value : ""
                          }
                          onChange={(e) => field.onChange(e.target.value)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </section>

            {/* ---- Vicidial ---- */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground/80 border-b pb-1.5">
                Vicidial
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-6">
                <div className="space-y-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Main
                  </p>
                  {[
                    "vicidial_address",
                    "vicidial_address_folder",
                    "vicidial_api_user",
                    "vicidial_api_password",
                  ].map((fieldName) => (
                    <FormField
                      key={fieldName}
                      control={form.control}
                      name={fieldName as keyof CreateClientValues}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="capitalize">
                            {fieldName.replace(/_/g, " ")}
                          </FormLabel>
                          <FormControl>
                            <Input
                              className="!mt-0"
                              {...field}
                              value={
                                typeof field.value === "string" ||
                                  typeof field.value === "number"
                                  ? field.value
                                  : ""
                              }
                              onChange={(e) => field.onChange(e.target.value)}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ))}

                  {/* Transfer Group Name - Chip/Tag Input */}
                  <FormField
                    control={form.control}
                    name="transfer_group_name"
                    render={({ field }) => {
                      const tags = (field.value || "")
                        .split(",")
                        .map((t: string) => t.trim())
                        .filter(Boolean);

                      const addTag = (value: string) => {
                        const trimmed = value.trim();
                        if (!trimmed) return;
                        const current = tags;
                        if (!current.includes(trimmed)) {
                          field.onChange([...current, trimmed].join(","));
                        }
                      };

                      const removeTag = (index: number) => {
                        const updated = tags.filter(
                          (_: string, i: number) => i !== index
                        );
                        field.onChange(updated.join(","));
                      };

                      return (
                        <FormItem>
                          <FormLabel>Transfer Group Name</FormLabel>
                          <FormControl>
                            <div
                              className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[40px] cursor-text"
                              onClick={(e) => {
                                const input = (
                                  e.currentTarget as HTMLElement
                                ).querySelector("input");
                                input?.focus();
                              }}
                            >
                              {tags.map((tag: string, idx: number) => (
                                <span
                                  key={`${tag}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded-full bg-blue-600 text-white px-2.5 py-0.5 text-xs font-semibold transition-colors hover:bg-blue-700"
                                >
                                  {tag}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeTag(idx);
                                    }}
                                    className="ml-0.5 rounded-full p-0.5 hover:bg-blue-800 focus:outline-none"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))}
                              <input
                                className="flex-1 min-w-[120px] bg-transparent outline-none placeholder:text-muted-foreground text-sm"
                                placeholder={
                                  tags.length === 0
                                    ? "Type and press Enter or comma"
                                    : ""
                                }
                                onKeyDown={(e) => {
                                  const input = e.currentTarget;
                                  if (e.key === "Enter" || e.key === ",") {
                                    e.preventDefault();
                                    addTag(input.value.replace(/,/g, ""));
                                    input.value = "";
                                  } else if (
                                    e.key === "Backspace" &&
                                    input.value === "" &&
                                    tags.length > 0
                                  ) {
                                    removeTag(tags.length - 1);
                                  }
                                }}
                                onBlur={(e) => {
                                  const val = e.currentTarget.value.trim();
                                  if (val) {
                                    addTag(val.replace(/,/g, ""));
                                    e.currentTarget.value = "";
                                  }
                                }}
                              />
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      );
                    }}
                  />
                </div>
                <div className="space-y-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Transfer
                  </p>
                  {[
                    "vicidial_transfer_address",
                    "vicidial_transfer_address_folder",
                    "vicidial_transfer_api_user",
                    "vicidial_transfer_api_pass",
                    "vicidial_transfer_user",
                  ].map((fieldName) => (
                    <FormField
                      key={fieldName}
                      control={form.control}
                      name={fieldName as keyof CreateClientValues}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="capitalize">
                            {fieldName.replace(/_/g, " ")}
                          </FormLabel>
                          <FormControl>
                            <Input
                              className="!mt-0"
                              {...field}
                              value={
                                typeof field.value === "string" ||
                                  typeof field.value === "number"
                                  ? field.value
                                  : ""
                              }
                              onChange={(e) => field.onChange(e.target.value)}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* ---- Network (create only) ---- */}
            {mode === "create" && (
              <section className="space-y-4">
                <h3 className="text-sm font-semibold text-foreground/80 border-b pb-1.5">
                  Network
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-x-6 gap-y-4">
                  <FormField
                    control={form.control}
                    name="ips"
                    render={({ field }) => {
                      const { valid } = parseIpList(field.value);
                      return (
                        <FormItem>
                          <FormLabel>IPs (optional)</FormLabel>
                          <FormControl>
                            <Input
                              className="!mt-0 font-mono"
                              placeholder="e.g. 34.1.2.3, 34.1.2.4"
                              {...field}
                              value={field.value ?? ""}
                            />
                          </FormControl>
                          {valid.length > 0 && !form.formState.errors.ips && (
                            <p className="text-xs text-muted-foreground">
                              {valid.length} IP(s) will be added to Client IPs
                            </p>
                          )}
                          <FormMessage />
                        </FormItem>
                      );
                    }}
                  />
                  <FormField
                    control={form.control}
                    name="ips_provider"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>IP provider</FormLabel>
                        <FormControl>
                          <Select
                            onValueChange={(val) =>
                              field.onChange(val === "none" ? null : val)
                            }
                            value={field.value ?? "none"}
                          >
                            <SelectTrigger className="w-full !mt-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Not set</SelectItem>
                              {PROVIDERS.map((p) => (
                                <SelectItem key={p} value={p}>
                                  {PROVIDER_LABELS[p]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </section>
            )}

            <div className="flex justify-end gap-2 pt-4 border-t">
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? (
                  <>
                    <span className="mr-5">
                      {mode === "update"
                        ? "Updating..."
                        : createClientData.button.submitting}
                    </span>
                    <CustomLoader />
                  </>
                ) : mode === "update" ? (
                  "Update Client"
                ) : (
                  createClientData.button.submit
                )}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
