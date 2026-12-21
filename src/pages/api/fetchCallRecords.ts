import { NextApiRequest, NextApiResponse } from "next";
import db from "@/lib/db";
import { formatDateForDB } from "@/utils/formatDateTime";
import { allowedClientIds, AuthedUser, requireClientAccess, withApiAuth } from "@/lib/auth/guard";
import { audit } from "@/lib/auth/state";

function toInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}

async function handler(req: NextApiRequest, res: NextApiResponse, user: AuthedUser) {
  const defaultToDate = new Date().toISOString().split("T")[0];

  const {
    client_id,
    client_ids,
    from_date = defaultToDate,
    to_date = `${defaultToDate} 23:59:59`,
    caller_id = null,
    call_id = null,
    search_term = null,
    page = 1,
    num_of_records = 10,
    user_id = null,
  } = req.body ?? {};

  // Resolve which clients to query. `null` means "all clients" and is only
  // allowed for admins (used by the "Client Wise" OFF toggle). Otherwise we
  // validate every requested id against the caller's tenant scope.
  let targetClientIds: number[] | null = null;

  if (Array.isArray(client_ids)) {
    if (client_ids.length === 0) {
      // Empty array: admins → all clients; others must name a client.
      const scope = await allowedClientIds(user);
      if (scope !== "all") {
        return res.status(400).json({ error: "client_ids is required" });
      }
      targetClientIds = null;
    } else {
      const ids = client_ids.map((id: unknown) => Number(id));
      if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0) || ids.length > 1000) {
        return res.status(400).json({ error: "client_ids is invalid" });
      }
      const scope = await allowedClientIds(user);
      if (scope !== "all" && ids.some((id) => !scope.includes(id))) {
        await audit("access_denied", { userId: user.id, email: user.email, details: { client_ids: ids } });
        return res.status(403).json({ error: "Forbidden" });
      }
      targetClientIds = Array.from(new Set(ids));
    }
  } else {
    // Back-compat single-client path (also handles client_id = null → all).
    const clientId = await requireClientAccess(user, client_id, res, { allowAll: true });
    if (clientId === null) return;
    targetClientIds = clientId === "all" ? null : [clientId as number];
  }

  const result = await db.query(
    `SELECT * FROM get_client_data_paginated($1::bigint[], $2, $3, $4, $5, $6, $7, $8, $9);`,
    [
      targetClientIds,
      from_date ? formatDateForDB(from_date) : null,
      to_date ? formatDateForDB(to_date) : null,
      caller_id === null || caller_id === "" ? null : String(caller_id),
      call_id === null || call_id === "" ? null : toInt(call_id, 0, 0, 2_147_483_647),
      search_term === null || search_term === "" ? null : String(search_term).slice(0, 200),
      toInt(page, 1, 1, 1_000_000),
      toInt(num_of_records, 10, 1, 100_000),
      user_id === null || user_id === "" ? null : String(user_id),
    ]
  );

  res.status(200).json({ callRecords: { rows: result.rows } });
}

export default withApiAuth(handler, { roles: { POST: ["admin", "user"] } });
