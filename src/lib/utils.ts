import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export enum Campaign {
  CGM = 10000,
  CGM_PILLS = 10001,
  ACA = 20000,
  MP = 30000,
  FE = 40000,
  FETEST = 40001,
  FEV2 = 40002,
  MVA = 50000,
  MC = 60000,
  HIMP = 70000,
}

export function getCampaignLabel(campaignName: string): string {
  const raw = (campaignName ?? "").trim();

  // Already a full Mongo collection name (e.g. GEN / auto-campaign tables like
  // "labels_80000_warranty", or a plain "labels_10000") — use it directly so
  // the Label Management editor can work on any collection, not just the fixed
  // campaign enum below.
  if (/^labels_[a-z0-9_]+$/i.test(raw)) {
    return raw;
  }

  // Otherwise treat it as a campaign NAME and map via the enum (unchanged).
  const normalizedName = raw.toUpperCase();
  if (!(normalizedName in Campaign)) {
    throw new Error(`Invalid campaign: "${campaignName}"`);
  }

  const campaignCode = Campaign[normalizedName as keyof typeof Campaign];
  return `labels_${campaignCode}`;
}
