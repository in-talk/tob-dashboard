// Reset the brain's in-memory corpus cache for one GEN label table.
//
// GEN tables (labels_80000_<slug>) load lazily and are then cached in the
// brain, and find_best_match results are TTL-cached. After editing a table's
// labels/keywords, call this so the running brain re-reads it without a restart
// — it proxies to the brain's GET /admin/reload-labels?table_name=<name>.
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiAuth } from "@/lib/auth/guard";
import { ADMIN } from "@/lib/auth/roles";

const GEN_CODE = "80000";
const NAME_RE = new RegExp(`^labels_${GEN_CODE}_[a-z0-9][a-z0-9_]*$`);

async function handler(req: NextApiRequest, res: NextApiResponse) {
  const name =
    (typeof req.body?.name === "string" && req.body.name) ||
    (typeof req.query.name === "string" && req.query.name) ||
    "";

  if (!NAME_RE.test(name)) {
    return res
      .status(400)
      .json({ ok: false, error: `Invalid table name "${name}".` });
  }

  const base = process.env.KEYWORD_API_URL;
  if (!base) {
    return res
      .status(500)
      .json({ ok: false, error: "KEYWORD_API_URL is not configured." });
  }

  try {
    const url =
      `${base}/admin/reload-labels` +
      `?campaign_id=${GEN_CODE}&table_name=${encodeURIComponent(name)}`;
    const response = await fetch(url, { method: "GET" });
    const data = await response.json().catch(() => ({}));
    return res.status(response.status).json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("reset-cache proxy failed:", message);
    return res
      .status(502)
      .json({ ok: false, error: `Could not reach the brain: ${message}` });
  }
}

export default withApiAuth(handler, { roles: { POST: ADMIN } });
