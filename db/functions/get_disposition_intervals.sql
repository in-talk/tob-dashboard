-- FUNCTION: public.get_disposition_intervals(timestamptz, timestamptz, integer, integer, integer, text)
--
-- Corrected disposition time-series for the dashboard chart.
--
-- What changed vs. the previous version
-- --------------------------------------
-- 1. PER-INTERVAL percentages (the main fix).
--    The old version computed every *_pct as a CUMULATIVE running total:
--        SUM(x_count) OVER (ORDER BY small_bucket) * 100.0
--          / SUM(interval_total) OVER (ORDER BY small_bucket)
--    With no frame clause that is a running sum from the start of the range to
--    the current row, i.e. "share of all calls SO FAR" — not "share of calls IN
--    THIS interval". That is why the lines were jumpy on the left (tiny early
--    denominator) and flat on the right (denominator keeps growing), looking
--    nothing like a normal rate-over-time chart. Each pct is now a plain
--    per-interval ratio: x_count / interval_total for that bucket only.
--
-- 2. Exposes the real per-point timestamp as `small_slot`.
--    `time_slot` / `time_label` are the LARGE bucket, so ~N small buckets share
--    the same value and cannot be used directly as an x coordinate. `small_slot`
--    is the actual timestamp of each point, added at the END of the row so the
--    change is backward-compatible (existing callers that SELECT * and ignore
--    unknown columns keep working; the frontend can switch to a real time axis
--    keyed on `small_slot`).
--
-- 3. Case-insensitive disposition matching: UPPER(disposition) = '...'
--    matches get_agent_disposition_report, so the chart and the agent table no
--    longer disagree when disposition codes are stored in mixed case.
--
-- Empty buckets are still emitted (generate_series + LEFT JOIN + COALESCE 0),
-- so gaps render as zeros rather than collapsing the axis.
--
-- Return type changed (new trailing column), so the old function must be
-- dropped before recreating.
DROP FUNCTION IF EXISTS public.get_disposition_intervals(timestamp with time zone, timestamp with time zone, integer, integer, integer, text);

CREATE OR REPLACE FUNCTION public.get_disposition_intervals(
    p_start_date timestamp with time zone,
    p_end_date timestamp with time zone,
    p_small_interval_minutes integer,
    p_large_interval_minutes integer,
    p_client_id integer,
    p_timezone text DEFAULT 'UTC'::text)
 RETURNS TABLE(
    time_slot timestamp with time zone,
    time_label text,
    interval_breakdown text,
    interval_position integer,
    interval_total bigint,
    xfer_pct numeric,
    dnc_pct numeric,
    rec_pct numeric,
    callbk_pct numeric,
    dc_pct numeric,
    dair_pct numeric,
    ri_pct numeric,
    a_pct numeric,
    lb_pct numeric,
    np_pct numeric,
    fas_pct numeric,
    dnq_pct numeric,
    na_pct numeric,
    small_slot timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
    small_interval_seconds INTEGER;
    large_interval_seconds INTEGER;
    intervals_per_large INTEGER;
BEGIN
    small_interval_seconds := p_small_interval_minutes * 60;
    large_interval_seconds := p_large_interval_minutes * 60;
    intervals_per_large := p_large_interval_minutes / p_small_interval_minutes;

    RETURN QUERY
    WITH time_series AS (
        SELECT generate_series(p_start_date, p_end_date, (p_small_interval_minutes || ' minutes')::interval) AS small_bucket
    ),
    interval_mapping AS (
        SELECT
            small_bucket,
            p_start_date + (p_large_interval_minutes || ' minutes')::interval *
            floor(extract(epoch from small_bucket - p_start_date) / large_interval_seconds) AS large_bucket,
            (floor(extract(epoch from small_bucket - p_start_date) / small_interval_seconds)::INTEGER % intervals_per_large) + 1 as position
        FROM time_series
    ),
    call_data AS (
        SELECT
            p_start_date + (p_small_interval_minutes || ' minutes')::interval *
            floor(extract(epoch from created_at - p_start_date) / small_interval_seconds) AS small_bucket,
            COUNT(*) as interval_total,
            COUNT(CASE WHEN UPPER(disposition) = 'XFER'   THEN 1 END) as XFER_count,
            COUNT(CASE WHEN UPPER(disposition) = 'DNC'    THEN 1 END) as DNC_count,
            COUNT(CASE WHEN UPPER(disposition) = 'REC'    THEN 1 END) as REC_count,
            COUNT(CASE WHEN UPPER(disposition) = 'CALLBK' THEN 1 END) as CALLBK_count,
            COUNT(CASE WHEN UPPER(disposition) = 'DC'     THEN 1 END) as DC_count,
            COUNT(CASE WHEN UPPER(disposition) = 'DAIR'   THEN 1 END) as DAIR_count,
            COUNT(CASE WHEN UPPER(disposition) = 'RI'     THEN 1 END) as RI_count,
            COUNT(CASE WHEN UPPER(disposition) = 'A'      THEN 1 END) as A_count,
            COUNT(CASE WHEN UPPER(disposition) = 'LB'     THEN 1 END) as LB_count,
            COUNT(CASE WHEN UPPER(disposition) = 'NP'     THEN 1 END) as NP_count,
            COUNT(CASE WHEN UPPER(disposition) = 'FAS'    THEN 1 END) as FAS_count,
            COUNT(CASE WHEN UPPER(disposition) = 'DNQ'    THEN 1 END) as DNQ_count,
            COUNT(CASE WHEN UPPER(disposition) = 'NA'     THEN 1 END) as NA_count
        FROM calls
        WHERE created_at BETWEEN p_start_date AND p_end_date
            AND disposition IS NOT NULL
            AND client_id = p_client_id
        GROUP BY 1
    ),
    complete_data AS (
        SELECT
            im.large_bucket,
            im.small_bucket,
            im.position,
            COALESCE(cd.interval_total, 0) as interval_total,
            COALESCE(cd.XFER_count, 0)   as XFER_count,
            COALESCE(cd.DNC_count, 0)    as DNC_count,
            COALESCE(cd.REC_count, 0)    as REC_count,
            COALESCE(cd.CALLBK_count, 0) as CALLBK_count,
            COALESCE(cd.DC_count, 0)     as DC_count,
            COALESCE(cd.DAIR_count, 0)   as DAIR_count,
            COALESCE(cd.RI_count, 0)     as RI_count,
            COALESCE(cd.A_count, 0)      as A_count,
            COALESCE(cd.LB_count, 0)     as LB_count,
            COALESCE(cd.NP_count, 0)     as NP_count,
            COALESCE(cd.FAS_count, 0)    as FAS_count,
            COALESCE(cd.DNQ_count, 0)    as DNQ_count,
            COALESCE(cd.NA_count, 0)     as NA_count
        FROM interval_mapping im
        LEFT JOIN call_data cd ON im.small_bucket = cd.small_bucket
        WHERE im.small_bucket >= p_start_date AND im.small_bucket <= p_end_date
    )
    SELECT
        cd.large_bucket::TIMESTAMPTZ as time_slot,
        -- Large-bucket label (local time) for grouping/axis ticks.
        to_char(cd.large_bucket AT TIME ZONE p_timezone, 'MM/DD HH24:MI') as time_label,
        -- Small-bucket label (local time) — the per-point time.
        to_char(cd.small_bucket AT TIME ZONE p_timezone, 'HH24:MI') as interval_breakdown,
        cd.position,
        cd.interval_total,
        -- PER-INTERVAL percentages: this bucket's count / this bucket's total.
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.XFER_count   * 100.0 / cd.interval_total, 1) ELSE 0 END as xfer_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.DNC_count    * 100.0 / cd.interval_total, 1) ELSE 0 END as dnc_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.REC_count    * 100.0 / cd.interval_total, 1) ELSE 0 END as rec_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.CALLBK_count * 100.0 / cd.interval_total, 1) ELSE 0 END as callbk_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.DC_count     * 100.0 / cd.interval_total, 1) ELSE 0 END as dc_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.DAIR_count   * 100.0 / cd.interval_total, 1) ELSE 0 END as dair_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.RI_count     * 100.0 / cd.interval_total, 1) ELSE 0 END as ri_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.A_count      * 100.0 / cd.interval_total, 1) ELSE 0 END as a_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.LB_count     * 100.0 / cd.interval_total, 1) ELSE 0 END as lb_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.NP_count     * 100.0 / cd.interval_total, 1) ELSE 0 END as np_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.FAS_count    * 100.0 / cd.interval_total, 1) ELSE 0 END as fas_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.DNQ_count    * 100.0 / cd.interval_total, 1) ELSE 0 END as dnq_pct,
        CASE WHEN cd.interval_total > 0 THEN ROUND(cd.NA_count     * 100.0 / cd.interval_total, 1) ELSE 0 END as na_pct,
        -- Honest per-point timestamp for a real time x-axis.
        cd.small_bucket::TIMESTAMPTZ as small_slot
    FROM complete_data cd
    ORDER BY cd.small_bucket;
END;
$function$;

ALTER FUNCTION public.get_disposition_intervals(timestamp with time zone, timestamp with time zone, integer, integer, integer, text)
    OWNER TO bilal_super_user;

-- The dashboard connects as myuser; let it execute the corrected function.
GRANT EXECUTE ON FUNCTION public.get_disposition_intervals(timestamp with time zone, timestamp with time zone, integer, integer, integer, text) TO myuser;
