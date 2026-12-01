// Label-table management for the GEN / auto campaign (80000).
//
// GEN clients don't get a hand-built `labels_<campaign>` collection; instead an
// admin creates a per-vertical label table here (e.g. `labels_80000_warranty`)
// and links it to the client via client_data.label_table_name. The brain
// (ai-voice-bot) then fetches that collection at runtime and node-agi serves
// audio from `campaign-<slug>/...` — all driven by the one table name.
//
//   GET  /api/label-tables                 -> every labels_* collection
//   GET  /api/label-tables?campaignCode=80000 -> only that campaign's tables
//   POST /api/label-tables { name, copyFrom? }
//        - name must match labels_80000_<slug> (slug = [a-z0-9][a-z0-9_]*)
//        - 409 if the collection already exists (no duplicates)
//        - copyFrom set  -> clone every label doc (minus _id) from that table
//        - copyFrom unset -> create an empty collection
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiAuth } from "@/lib/auth/guard";
import { ADMIN } from "@/lib/auth/roles";
import clientPromise from "@/lib/mongodb";

// GEN campaign code. New-table names are namespaced under it so the slug flows
// through to the brain (label_table_name) and node-agi audio path unchanged.
const GEN_CODE = 80000;
const NAME_RE = new RegExp(`^labels_${GEN_CODE}_[a-z0-9][a-z0-9_]*$`);
const LABELS_PREFIX = "labels_";

async function listLabelCollections(): Promise<string[]> {
  const client = await clientPromise;
  const db = client.db();
  const cols = await db.listCollections({}, { nameOnly: true }).toArray();
  return cols
    .map((c) => c.name)
    .filter((n) => n.startsWith(LABELS_PREFIX))
    .sort();
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  switch (req.method) {
    case "GET":
      return getTables(req, res);
    case "POST":
      return createTable(req, res);
    default:
      res.setHeader("Allow", ["GET", "POST"]);
      return res
        .status(405)
        .json({ ok: false, error: `Method ${req.method} Not Allowed` });
  }
}

async function getTables(req: NextApiRequest, res: NextApiResponse) {
  try {
    const { campaignCode } = req.query as { campaignCode?: string };
    let tables = await listLabelCollections();
    if (campaignCode) {
      const prefix = `${LABELS_PREFIX}${campaignCode}_`;
      tables = tables.filter((n) => n.startsWith(prefix));
    }
    return res.status(200).json({ ok: true, tables });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Failed to list label tables:", message);
    return res.status(500).json({ ok: false, error: "Failed to list label tables" });
  }
}

async function createTable(req: NextApiRequest, res: NextApiResponse) {
  try {
    const body = (req.body ?? {}) as { name?: unknown; copyFrom?: unknown };
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const copyFrom =
      typeof body.copyFrom === "string" && body.copyFrom.trim()
        ? body.copyFrom.trim()
        : null;

    // 1. Name format: labels_80000_<slug>. Not an open field.
    if (!NAME_RE.test(name)) {
      return res.status(400).json({
        ok: false,
        error:
          `Invalid table name "${name}". Use the format ` +
          `labels_${GEN_CODE}_<slug> where <slug> is lowercase letters, ` +
          `digits and underscores (e.g. labels_${GEN_CODE}_warranty).`,
      });
    }

    const client = await clientPromise;
    const db = client.db();

    // 2. No duplicates.
    const already = await db.listCollections({ name }).toArray();
    if (already.length > 0) {
      return res
        .status(409)
        .json({ ok: false, error: `Table "${name}" already exists.` });
    }

    // 3. Optional copy-from: must be an existing labels_* collection.
    if (copyFrom) {
      if (!copyFrom.startsWith(LABELS_PREFIX)) {
        return res.status(400).json({
          ok: false,
          error: `copyFrom "${copyFrom}" is not a labels_* collection.`,
        });
      }
      const src = await db.listCollections({ name: copyFrom }).toArray();
      if (src.length === 0) {
        return res.status(404).json({
          ok: false,
          error: `Source table "${copyFrom}" does not exist.`,
        });
      }
      const srcDocs = await db.collection(copyFrom).find({}).toArray();
      if (srcDocs.length > 0) {
        // Clone without _id so Mongo assigns fresh ones in the new collection.
        const cloned = srcDocs.map((doc) => {
          const rest = { ...doc };
          delete (rest as { _id?: unknown })._id;
          return rest;
        });
        await db.collection(name).insertMany(cloned);
        return res.status(201).json({
          ok: true,
          name,
          copiedFrom: copyFrom,
          documents: cloned.length,
        });
      }
      // Source was empty -> fall through to an empty collection.
    }

    // 4. Blank collection.
    await db.createCollection(name);
    return res.status(201).json({ ok: true, name, documents: 0 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Failed to create label table:", message);
    return res.status(500).json({ ok: false, error: "Failed to create label table" });
  }
}

export default withApiAuth(handler, { roles: ADMIN });
