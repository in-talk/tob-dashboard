import * as XLSX from "xlsx";

import { fetcher } from "@/utils/fetcher";
import type {
  WeirdCase,
  TypoCorrection,
  NonAgePattern,
  LabelKeyword,
  PositiveNegativePattern,
} from "@/types/ageMechanism";

const ROUTES = {
  weirdCases: "/api/age-classifier/weird-cases",
  typoCorrections: "/api/age-classifier/typo-corrections",
  nonAgePatterns: "/api/age-classifier/non-age-patterns",
  labelKeywords: "/api/label-keywords",
  posNegPatterns: "/api/age-classifier/positive-negative-patterns",
};

const statusOf = (active: boolean) => (active ? "Active" : "Inactive");

/**
 * Builds a worksheet from an explicit header row plus data rows so every sheet
 * keeps a stable column order and still carries its headers when a tab has no
 * entries.
 */
function sheetFromRows(headers: string[], rows: (string | number)[][]) {
  return XLSX.utils.aoa_to_sheet([headers, ...rows]);
}

/**
 * Fetches every Age Mechanism tab's data and downloads a single Excel workbook
 * with one sheet per tab. Data is pulled fresh at call time, so it reflects the
 * latest server state regardless of which tabs the user has opened. Returns the
 * total number of exported rows.
 */
export async function downloadAgeMechanismExcel(): Promise<number> {
  const [weird, typos, nonAge, keywords, posNeg] = await Promise.all([
    fetcher(ROUTES.weirdCases) as Promise<WeirdCase[]>,
    fetcher(ROUTES.typoCorrections) as Promise<TypoCorrection[]>,
    fetcher(ROUTES.nonAgePatterns) as Promise<NonAgePattern[]>,
    fetcher(ROUTES.labelKeywords) as Promise<LabelKeyword[]>,
    fetcher(ROUTES.posNegPatterns) as Promise<PositiveNegativePattern[]>,
  ]);

  const weirdRows = weird ?? [];
  const typoRows = typos ?? [];
  const nonAgeRows = nonAge ?? [];
  const keywordRows = keywords ?? [];
  const posNegRows = posNeg ?? [];

  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      ["Input", "Output (Age)", "Category", "Status"],
      weirdRows.map((r) => [r.input, r.output, r.category, statusOf(r.active)])
    ),
    "Weird Cases"
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      ["Pattern", "Correction", "Status"],
      typoRows.map((r) => [r.pattern, r.correction, statusOf(r.active)])
    ),
    "Typo Corrections"
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      ["Text", "Classification", "Status"],
      nonAgeRows.map((r) => [r.text, r.classification, statusOf(r.active)])
    ),
    "Non-Age Patterns"
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      ["Keyword", "Label", "Match Type", "Status"],
      keywordRows.map((r) => [
        r.keyword,
        r.label,
        r.match_type,
        statusOf(r.active),
      ])
    ),
    "Label Keywords"
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      ["Text", "Label", "Status"],
      posNegRows.map((r) => [r.text, r.label, statusOf(r.active)])
    ),
    "Pos-Neg Patterns"
  );

  const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
  XLSX.writeFile(wb, `age-mechanism-${timestamp}.xlsx`);

  return (
    weirdRows.length +
    typoRows.length +
    nonAgeRows.length +
    keywordRows.length +
    posNegRows.length
  );
}
