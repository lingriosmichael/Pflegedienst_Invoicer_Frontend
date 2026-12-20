import { API_BASE_URL } from "./config";
import { getToken, clearToken } from "./auth";
import { errorText } from "./error-text.ts";
import { fileNameFromContentDisposition, invoiceFileName } from "./invoice-file-name.ts";
import { readInvoiceFilesFailure, readInvoiceFilesResponse, type InvoiceFilesProgress } from "./invoice-files-download.ts";

/**
 * fetch() wrapper that attaches the session token to every backend request.
 * On a 401 (missing/expired session), clears the token so the auth guard
 * redirects to /login on the next render.
 */
export async function apiFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    clearToken();
  }
  return response;
}

/**
 * A failed backend call: `message` is the German `detail` or a generic German
 * fallback (error-text.ts, glossary §8). `detail` keeps the backend's own text
 * for code that maps known English refusals to German (rzh-review.ts); it is
 * never shown as is. `body` keeps the structured fields some errors carry next
 * to `detail` (for example the Leistungspaket 409: `code`, `patients`).
 */
export class ApiError extends Error {
  readonly status: number
  readonly body: Record<string, unknown> | null
  readonly detail: string | null
  /** Which call failed, for developers (never shown). */
  readonly call: string | null
  constructor(
    message: string,
    status: number,
    body: Record<string, unknown> | null = null,
    detail: string | null = null,
    call: string | null = null
  ) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.body = body
    this.detail = detail
    this.call = call
  }
}

// `context` names the call for developers (ApiError.call); it never reaches the screen.
async function ok<T>(response: Response, context: string): Promise<T> {
  if (!response.ok) {
    // FastAPI errors we raise deliberately (HTTPException) have a plain
    // string `detail`; German ones are meant for staff. Anything else — an
    // English detail, a 5xx, FastAPI's default 422 validation body, an HTML
    // error page — gets the generic German sentence (error-text.ts).
    let detail: string | undefined;
    let structured: Record<string, unknown> | null = null;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
        structured = body;
      }
    } catch {
      // Response body wasn't JSON; use the generic fallback below.
    }
    throw new ApiError(errorText(response.status, detail), response.status, structured, detail ?? null, context);
  }
  return response.json() as Promise<T>;
}

// ==============================
// Auth
// ==============================

export async function loginAPI(username: string, password: string): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("Zu viele fehlgeschlagene Anmeldeversuche. Bitte später erneut versuchen.");
    }
    throw new Error("Benutzername oder Passwort ist falsch.");
  }
  const data = await response.json();
  return data.access_token as string;
}

// ==============================
// Upload / import flow
// ==============================

export interface UploadResult {
  status: string;
  /** Stored name on the server; use it for prepare and process. */
  filename: string;
  /** The original name, cleaned; shown to staff. */
  display_name?: string;
  size?: number;
}

export async function uploadPdfAPI(file: File, abrechnungsmonat?: string): Promise<UploadResult> {
  const form = new FormData();
  form.append("file", file, file.name);
  if (abrechnungsmonat) form.append("abrechnungsmonat", abrechnungsmonat);
  const response = await apiFetch(`${API_BASE_URL}/upload_pdf`, { method: "POST", body: form });
  return ok(response, "Fehler bei /upload_pdf");
}

/** The Abrechnungsdatei registered and evaluated as RZH evidence at prepare (spec D2). No money effect. */
export interface PrepareRzhResult {
  batch_id: string | null;
  status: "registered" | "already_registered" | "failed";
  parse_status: "parsed" | "incomplete" | "registered" | "failed";
  items: number;
  financial_effects_applied: false;
}

export interface PrepareResult {
  status: string;
  import_id: string;
  file_name: string;
  display_name?: string;
  prepared_chunks: number;
  imported_chunks: number;
  summary_available: boolean;
  rzh?: PrepareRzhResult;
  /**
   * True: this file (same content, any name) was already uploaded for the
   * month; nothing new was registered. False: a new file of the month, e.g.
   * RZH's second batch, counted in addition to the others. Backend PR 13.
   */
  already_uploaded?: boolean;
  /** Files (import jobs) of the month after this prepare. Backend PR 13. */
  month_files?: number;
}

export async function preparePdfAPI(params: {
  file_name: string;
  abrechnungsmonat: string;
  mode?: "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";
  /** The original file name from the upload; a label only. */
  display_name?: string;
}): Promise<PrepareResult> {
  const response = await apiFetch(`${API_BASE_URL}/prepare_pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return ok(response, "Fehler bei /prepare_pdf");
}

export type ImportFailureReason =
  | "unsupported_care_account"
  | "unreadable_section"
  | "incomplete_patient_identity"
  | "coverage_exceeds_total"
  | "reversed_service_period"
  | "service_total_mismatch"
  | "missing_source_identity"
  | "invalid_value"
  | "unexpected_error";

export interface ImportFailure {
  chunk_id: string;
  code: string;
  reason?: ImportFailureReason;
  section_number?: number | null;
  patient_name?: string | null;
  care_account?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  /** German reason from GET /imports/{id}/failures. */
  reason_text?: string;
}

export interface ProcessResult {
  status: string;
  mode: string;
  import_id: string;
  imported_chunks: number;
  inserted: number;
  attempted: number;
  committed: number;
  duplicates: number;
  failed: number;
  failed_ids: string[];
  failures: ImportFailure[];
  reconciliation_rematch?: {
    status: "completed" | "failed";
    newly_matched?: number;
    still_unresolved?: number;
    financial_effects_applied: false;
  } | null;
}

export async function retryFailedImportAPI(
  importId: string,
  mode: string,
): Promise<ProcessResult> {
  const response = await apiFetch(`${API_BASE_URL}/retry_failed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ import_id: importId, mode }),
  });
  return ok(response, "Fehler beim Wiederholen des Imports");
}

/**
 * Sections the newest run of a care account did not take over (read-only).
 * The patient name is re-read from the PDF on every request, never stored.
 */
export async function getImportFailuresAPI(
  importId: string,
  mode: "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung",
): Promise<{ status: string; import_id: string; patient_names_available: boolean; failures: ImportFailure[] }> {
  const response = await apiFetch(
    `${API_BASE_URL}/imports/${encodeURIComponent(importId)}/failures?mode=${encodeURIComponent(mode)}`,
    { cache: "no-store" },
  );
  return ok(response, "Die nicht übernommenen Einträge konnten nicht geladen werden");
}

/** Answer of POST /imports/{id}/failures/close. `also_closed`: the same section in another file of the month. */
export interface CloseImportFailuresResult {
  status: string;
  import_id: string;
  invoicing_month: string;
  mode: ImportMode;
  closed: string[];
  already_closed: string[];
  also_closed: { import_id: string; chunk_ids: string[] }[];
}

/**
 * "Ohne Übernahme abschließen": the failed sections stop counting as open; no
 * money or invoice effect. Reason required (3 to 500 characters). 409
 * `not_open` / `import_changed` when the list is out of date.
 */
export async function closeImportFailuresAPI(
  importId: string,
  body: { mode: ImportMode; chunk_ids: string[]; reason: string },
): Promise<CloseImportFailuresResult> {
  const response = await apiFetch(`${API_BASE_URL}/imports/${encodeURIComponent(importId)}/failures/close`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return ok(response, "Der Eintrag konnte nicht abgeschlossen werden");
}

/** One entry of a same-period conflict: what one file bills for the period. Contains amounts; staff page only. */
export interface SamePeriodEntry {
  care_event_id: string;
  /** The entry the newer file brought in (held back from billing). */
  flagged: boolean;
  source_import_id: string | null;
  /** Null for entries imported before files were recorded on them. */
  file_display_name: string | null;
  sum_total_cents: number;
  sum_covered_cents: number;
  services: { service_code: string | null; service_description: string | null; quantity_value: number | null; line_total_cents: number }[];
  billing_detail_id: string | null;
  billing_status: string | null;
  invoice_number: string | null;
  /** False: this entry can only be kept (issued invoice, RZH match or ledger booking). */
  can_discard: boolean;
  discard_blocked_reason: "invoice_issued" | "rzh_matched" | "entlastung_ledger" | null;
}

/**
 * Two files of the month bill the same patient, Pflegekonto and period with
 * other lines or amounts (RZH corrected a section in its second file). The
 * newer entry is held back from drafts until staff keep one. Backend PR 13.
 */
export interface SamePeriodConflict {
  care_event_id: string;
  patient_id: string | null;
  patient_name: string;
  event_type: string | null;
  care_account: string | null;
  period_start_date: string | null;
  period_end_date: string | null;
  /** Every entry staff can keep, oldest first. */
  entries: SamePeriodEntry[];
}

export async function getSamePeriodConflictsAPI(
  abrechnungsmonat: string,
): Promise<{ status: string; invoicing_month: string; count: number; conflicts: SamePeriodConflict[] }> {
  const response = await apiFetch(
    `${API_BASE_URL}/imports/same-period-conflicts?abrechnungsmonat=${encodeURIComponent(abrechnungsmonat)}`,
    { cache: "no-store" },
  );
  return ok(response, "Die unterschiedlichen Einträge konnten nicht geladen werden");
}

/** Keep one entry of a conflict; the others are removed with their unissued drafts (409 when one can't be removed). */
export async function resolveSamePeriodConflictAPI(
  careEventId: string,
  keepCareEventId: string,
): Promise<{ status: string; invoicing_month: string; kept_care_event_id: string; discarded_care_event_ids: string[] }> {
  const response = await apiFetch(
    `${API_BASE_URL}/imports/same-period-conflicts/${encodeURIComponent(careEventId)}/resolve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keep_care_event_id: keepCareEventId }),
    },
  );
  return ok(response, "Der Eintrag konnte nicht übernommen werden");
}

export async function processPdfAPI(params: {
  file_name: string;
  abrechnungsmonat: string;
  mode: "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";
  /** The prepared job; the backend checks it against the file and month. */
  import_id?: string;
}): Promise<ProcessResult> {
  const response = await apiFetch(`${API_BASE_URL}/process_pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return ok(response, "Fehler bei /process_pdf");
}

export interface ImportedFile {
  filename: string;
  filepath: string;
  file_hash: string;
  size: number;
  modified: number;
}

export async function listPreviousImportsAPI(): Promise<{ files: ImportedFile[] }> {
  const response = await apiFetch(`${API_BASE_URL}/previous_imports`);
  return ok(response, "Fehler bei /previous_imports");
}

// POST /reimport_pdf is no longer called from the staff app: files are uploaded
// and imported only in step 1 of "Monat abschließen" (Michael, 17 Dec 2026).

// ==============================
// Invoice generation
// ==============================

/** One row of an issue-all run, read back after rendering. */
export interface IssueRow {
  billing_detail_id: string;
  /** Null only when numbering itself failed. */
  invoice_number: number | null;
  patient_name: string;
  /** Rechnungsbetrag: amount owed plus the Leistungspaket, as on the PDF. */
  amount_cents: number;
  /** A late SGB XI block billed on its own (backend PR 16), else null. */
  nachberechnung?: NachberechnungView | null;
}

/**
 * POST /sgbxi-invoices/issue-all. Only rows without a PDF are rendered
 * (drafts and failed issues); `issued` and `failed_rows` list them.
 */
export interface IssueAllResult {
  status: string;
  message: string;
  invoicing_month: string;
  generated: number;
  total_cases: number;
  failed: number;
  skipped?: number;
  issued?: IssueRow[];
  failed_rows?: IssueRow[];
}

/**
 * Derived on the backend (`app/invoice_state.py`) the same way for every screen:
 * - `patient_pays`: what the patient pays, Privatanteil incl. the 40 € Leistungspaket;
 *   the amount printed on the PDF while the PDF is current.
 * - `pdf_state`: `none` (no number yet), `current`, `outdated` (lines edited after the
 *   PDF was created; recreate it, the number stays) or `missing` (number, no PDF).
 * - `locked`: sent or paid; lines and PDF can no longer be changed.
 */
export type PdfState = "none" | "current" | "outdated" | "missing";

export interface InvoiceView {
  patient_pays: number;
  service_packet_amount: number;
  pdf_state: PdfState;
  locked: boolean;
}

export interface SgbxiInvoiceCandidate extends InvoiceView {
  billing_detail_id: string;
  patient_name: string;
  care_event_id: string;
  event_type: "SGBXI" | "ServicePacket";
  service_period: string;
  period_start_date: string | null;
  period_end_date: string | null;
  sum_total: number;
  sum_covered: number;
  investment_cost: number;
  amount_owed: number;
  /** Set on a failed issue: "Erneut ausstellen" keeps this number. */
  invoice_number: number | null;
  /** Older name of `patient_pays`. */
  invoice_total: number;
  /** Rechnungsbetrag in cents (GET /sgbxi-invoices/drafts). */
  amount_cents?: number;
  /** Number allocated, PDF never rendered (GET /sgbxi-invoices/drafts). */
  issue_failed?: boolean;
  /** A late SGB XI block billed on its own (backend PR 16), else null. */
  nachberechnung?: NachberechnungView | null;
}

/** A patient named by the Leistungspaket 409 or by `packet_start_missing`. */
export interface PacketBlockPatient {
  patient_id: string | number;
  patient_name: string;
}

/** A late-submitted SGB XI block held back because its service month already
 *  has an SGB XI block for the same patient (one Pflegegrad limit per month). */
export interface LateBlockConflict {
  care_event_id: string;
  patient_name: string;
  period_start_date: string;
  period_end_date: string;
  sum_total: number;
  service_month: string;
  existing_care_event_ids: string[];
  existing_invoice_numbers: number[];
  /** Backend PR 16 (app/late_sgbxi.py `describe_conflict`); absent before. */
  patient_id?: string | number | null;
  /** Abrechnungsmonat the block arrived in, where a Nachberechnung is billed (`MMYYYY`). */
  invoicing_month?: string | null;
  /** "August 2026" */
  service_month_label?: string;
  /** T, the block's total. */
  sum_total_cents?: number;
  /** The RZH Kassenanteil: the dialog's prefill. */
  rzh_kassenanteil_cents?: number;
  /** 6 % of T (same rounding as readiness). */
  investment_cost_cents?: number;
  /** Privatanteil with the RZH Kassenanteil; for another C: T − C + investment_cost_cents. */
  amount_owed_cents?: number;
  /** The issued invoice of the service month a Nachberechnung refers to; all null when there is none. */
  reference_billing_detail_id?: string | null;
  reference_invoice_number?: number | null;
  /** `dd.mm.yyyy` */
  reference_invoice_date?: string | null;
}

/** A late SGB XI block billed on its own (`nachberechnung` on draft, issue and invoice list rows). */
export interface NachberechnungView {
  /** `MMYYYY` */
  service_month: string | null;
  /** "August 2026" */
  service_month_label: string;
  reference_billing_detail_id: string | null;
  reference_invoice_number: number | null;
  /** `dd.mm.yyyy` */
  reference_invoice_date: string | null;
  kassenanteil_cents: number | null;
  rzh_kassenanteil_cents: number | null;
}

/** A held-back block resolved in its Abrechnungsmonat (GET /sgbxi-invoices/late-blocks `resolved`). */
export interface ResolvedLateBlock {
  care_event_id: string;
  billing_detail_id: string;
  outcome: "nachberechnung" | "closed_without_invoice";
  patient_id: string | number | null;
  patient_name: string;
  period_start_date: string | null;
  period_end_date: string | null;
  /** `MMYYYY` */
  service_month: string | null;
  invoice_number: number | null;
  billing_status: string | null;
  /** Rechnungsbetrag of the Nachberechnung; 0 when closed. */
  amount_cents: number;
  nachberechnung: NachberechnungView | null;
  /** "Ohne Rechnung abschließen": the reason staff gave. */
  reason: string | null;
  actor: string | null;
  resolved_at: string | null;
}

export interface LateBlocks {
  status: string;
  invoicing_month: string;
  open: LateBlockConflict[];
  resolved: ResolvedLateBlock[];
}

/** Held-back late SGB XI blocks of an Abrechnungsmonat: still open and already resolved. */
export async function getLateBlocksAPI(invoicingMonth: string): Promise<LateBlocks> {
  const response = await apiFetch(
    `${API_BASE_URL}/sgbxi-invoices/late-blocks?abrechnungsmonat=${encodeURIComponent(invoicingMonth)}`
  );
  return ok(response, "Die nachgereichten Leistungen konnten nicht geladen werden");
}

export interface NachberechnungResult extends InvoiceView {
  status: string;
  outcome: "nachberechnung";
  care_event_id: string;
  billing_detail_id: string;
  invoicing_month: string;
  invoice_number: number | null;
  billing_status: string;
  amount_cents: number;
  nachberechnung: NachberechnungView;
  /** `issue: true` and only issuing failed: the draft stands, this says why. */
  issue_error: string | null;
}

/**
 * "Als Nachberechnung abrechnen". 409 `code`: `already_resolved`, `not_held_back`,
 * `event_changed` (sum differs from `expected_sum_total_cents`), `same_period_open`.
 */
export async function createNachberechnungAPI(
  careEventId: string,
  body: { kassenanteil_cents: number; issue?: boolean; expected_sum_total_cents?: number }
): Promise<NachberechnungResult> {
  const response = await apiFetch(
    `${API_BASE_URL}/sgbxi-invoices/late-blocks/${encodeURIComponent(careEventId)}/nachberechnung`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return ok(response, "Die Nachberechnung konnte nicht angelegt werden");
}

/** "Ohne Rechnung abschließen": reason 3–500 characters. Same 409 codes. */
export async function closeLateBlockAPI(
  careEventId: string,
  body: { reason: string; expected_sum_total_cents?: number }
): Promise<{ status: string; outcome: "closed_without_invoice"; care_event_id: string; billing_detail_id: string; invoicing_month: string; billing_status: string; reason: string }> {
  const response = await apiFetch(
    `${API_BASE_URL}/sgbxi-invoices/late-blocks/${encodeURIComponent(careEventId)}/close`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return ok(response, "Die nachgereichten Leistungen konnten nicht abgeschlossen werden");
}

export async function prepareSgbxiInvoicesAPI(invoicingMonth: string): Promise<{
  status: string;
  created: number;
  invoicing_month: string;
  candidates: SgbxiInvoiceCandidate[];
  late_block_conflicts: LateBlockConflict[];
}> {
  const response = await apiFetch(`${API_BASE_URL}/sgbxi-invoices/prepare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat: invoicingMonth }),
  });
  return ok(response, "Fehler beim Vorbereiten der SGB-XI-Rechnungen");
}

export interface SgbxiDrafts {
  status: string;
  invoicing_month: string;
  /** Rows still to issue: drafts and failed issues. */
  candidates: SgbxiInvoiceCandidate[];
  count: number;
  total_cents: number;
  late_block_conflicts: LateBlockConflict[];
  /** Patients whose undecided Leistungspaket start month blocks the month (empty when nothing blocks). */
  packet_start_missing: PacketBlockPatient[];
}

/** Read-only list of the month's SGB XI rows still to issue (step 3 reload, no writes). */
export async function listSgbxiDraftsAPI(invoicingMonth: string): Promise<SgbxiDrafts> {
  const response = await apiFetch(
    `${API_BASE_URL}/sgbxi-invoices/drafts?abrechnungsmonat=${encodeURIComponent(invoicingMonth)}`
  );
  return ok(response, "Die Rechnungsentwürfe konnten nicht geladen werden");
}

export async function issueAllSgbxiInvoicesAPI(invoicingMonth: string): Promise<IssueAllResult> {
  const response = await apiFetch(`${API_BASE_URL}/sgbxi-invoices/issue-all`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat: invoicingMonth }),
  });
  return ok(response, "Fehler beim Erstellen der SGB-XI-Rechnungen");
}

interface MarkReadyResult {
  status: string;
  updated: number;
}

export async function markReadyAPI(invoicing_month: string, only_positive = false): Promise<MarkReadyResult> {
  const response = await apiFetch(`${API_BASE_URL}/mark_ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoicing_month, only_positive }),
  });
  return ok(response, "Fehler bei /mark_ready");
}

// ==============================
// Patients
// ==============================

export interface Patient {
  id: number | string;
  name: string;
  birthdate: string;
  insurance_number: string;
  care_level: string;
  address: string;
  street_name?: string;
  street_number?: string;
  postal_code?: string;
  city?: string;
  debtor_number: string;
  include_service_packet: boolean;
  /** Start month (`MMYYYY`) of the current packet period; null while off or undecided. */
  service_packet_since?: string | null;
  /** Toggle and history disagree: staff must set the start (or stop) month. */
  service_packet_start_needed?: boolean;
  /** Flagged at import, e.g. no valid birthdate. */
  needs_review?: boolean;
  review_reasons?: string[];
}

/** Body of POST /patient and PUT /patient/{id}. */
export interface PatientWrite {
  name: string;
  birthdate: string;
  insurance_number: string;
  care_level: string;
  street_name: string;
  street_number: string;
  postal_code: string;
  city: string;
  debtor_number: string;
  include_service_packet: boolean;
  /**
   * Only when the toggle changes: start month (on) or stop month, the first
   * month without the packet (off). Omitted: the backend default.
   */
  service_packet_month?: string;
  /** Needed when `service_packet_month` is earlier than the default. */
  service_packet_reason?: string;
}

export async function listPatientsAPI(): Promise<{ status: string; patients: Patient[] }> {
  const response = await apiFetch(`${API_BASE_URL}/patients`);
  return ok(response, "Fehler bei /patients");
}

export async function createPatientAPI(patient: PatientWrite): Promise<{ status: string; patient_id: string }> {
  const response = await apiFetch(`${API_BASE_URL}/patient`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  return ok(response, "Fehler bei /patient POST");
}

export async function updatePatientAPI(patientId: number | string, patient: PatientWrite): Promise<{ status: string }> {
  const response = await apiFetch(`${API_BASE_URL}/patient/${patientId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  return ok(response, "Fehler bei /patient PUT");
}

/**
 * Set a missing Leistungspaket start month, or move it earlier. The packet
 * must be on; the reason is logged with the change.
 */
export async function setServicePacketStartAPI(
  patientId: number | string,
  startMonth: string,
  reason: string
): Promise<{ status: string; service_packet_since: string; previous_start_month: string | null }> {
  const response = await apiFetch(`${API_BASE_URL}/patient/${encodeURIComponent(String(patientId))}/service-packet-start`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ start_month: startMonth, reason }),
  });
  return ok(response, "Der Startmonat des Leistungspakets konnte nicht gespeichert werden");
}

export async function deletePatientAPI(patientId: number | string): Promise<{ status: string; deleted: boolean }> {
  const response = await apiFetch(`${API_BASE_URL}/patient/${patientId}`, { method: "DELETE" });
  return ok(response, "Fehler bei /patient DELETE");
}

// ==============================
// Billing management (Rechnungsverwaltung)
// ==============================

export interface BillingPatient {
  id: string;
  name: string;
  pending_count: number;
}

export interface BillingDetail extends InvoiceView {
  billing_detail_id: string;
  care_event_id: string;
  invoicing_month: string;
  sum_covered: number;
  sum_total: number;
  amount_owed: number;
  billing_status: string;
  invoice_number: number | null;
  date_invoice_created: string | null;
  date_invoice_sent: string | null;
  date_invoice_paid: string | null;
  event_type: string;
  period_start_date: string;
  period_end_date: string;
  care_account: string;
  services_count: number;
  /** Older name of `patient_pays`. */
  invoice_total: number;
}

export interface ServiceItem {
  service_code: string;
  service_description: string;
  quantity_value: number;
  unit_price: number;
  line_total: number;
}

export async function getBillingPatientsAPI(): Promise<{ status: string; patients: BillingPatient[] }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/patients`);
  return ok(response, "Fehler bei /billing/patients");
}

export async function getPatientPendingBillingAPI(
  patientId: string
): Promise<{ status: string; billing_details: BillingDetail[] }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/patient/${patientId}/pending`);
  return ok(response, "Fehler bei /billing/patient/pending");
}

export async function getBillingDetailServicesAPI(billingDetailId: string): Promise<InvoiceView & {
  status: string;
  billing_detail_id: string;
  care_event_id: string;
  services: ServiceItem[];
  sum_covered: number;
  sum_total: number;
  invoice_number: number | null;
  billing_status: string;
}> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/services`);
  return ok(response, "Fehler bei /billing/detail/services GET");
}

export async function updateBillingDetailServicesAPI(
  billingDetailId: string,
  services: ServiceItem[],
  sumCovered?: number
): Promise<InvoiceView & {
  status: string;
  sum_total: number;
  sum_covered: number;
  amount_owed: number;
  services_count: number;
  invoice_number: number | null;
}> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/services`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ services, sum_covered: sumCovered }),
  });
  return ok(response, "Fehler bei /billing/detail/services PUT");
}

export async function regenerateBillingPdfAPI(
  billingDetailId: string
): Promise<InvoiceView & { status: string; message: string; invoice_number: number | null }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/regenerate-pdf`, {
    method: "POST",
  });
  return ok(response, "Fehler bei /billing/detail/regenerate-pdf");
}

/** Saves a blob under `fileName` through a temporary link. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function fetchBillingPdf(billingDetailId: string): Promise<Response> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/pdf`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : "Das PDF konnte nicht geladen werden.");
  }
  return response;
}

/**
 * Downloads the invoice PDF under the server's name (`Rechnung_<Nr>_<Nachname-Vorname>_<JJJJ-MM>.pdf`,
 * Content-Disposition). Returns the file name used.
 */
export async function viewBillingPdfAPI(billingDetailId: string, invoiceNumber?: number | null): Promise<string> {
  const response = await fetchBillingPdf(billingDetailId);
  const fileName = invoiceFileName(response.headers.get("Content-Disposition"), invoiceNumber);
  saveBlob(await response.blob(), fileName);
  return fileName;
}

/**
 * Shows the invoice PDF in `target`, a tab the caller opened synchronously on
 * the click (a tab opened after the request would be blocked as a pop-up).
 * Without a tab it downloads the PDF instead.
 */
export async function openBillingPdfAPI(
  billingDetailId: string,
  target: Window | null,
  invoiceNumber?: number | null
): Promise<"opened" | "downloaded"> {
  let response: Response;
  try {
    response = await fetchBillingPdf(billingDetailId);
  } catch (error) {
    target?.close();
    throw error;
  }
  return showPdf(response, target, invoiceFileName(response.headers.get("Content-Disposition"), invoiceNumber));
}

async function showPdf(response: Response, target: Window | null, fileName: string): Promise<"opened" | "downloaded"> {
  if (!target || target.closed) {
    saveBlob(await response.blob(), fileName);
    return "downloaded";
  }
  const blob = new Blob([await response.blob()], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  target.location.href = url;
  // The tab keeps the loaded document; the URL is only needed for a reload.
  window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
  return "opened";
}

export async function updateBillingStatusAPI(
  billingDetailId: string,
  billingStatus: string
): Promise<{ status: string; billing_status: string }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ billing_status: billingStatus }),
  });
  return ok(response, "Fehler beim Status-Update");
}

// ==============================
// Invoice list ("Rechnungen", spec Feature 2)
// ==============================

export type InvoiceArt =
  | "sgbxi"
  | "entlastung"
  | "leistungspaket"
  | "sgbv"
  | "verhinderungspflege"
  | "beratungsbesuch"
  | "sonstige";

/** Rechnungsstatus derived on the backend (glossary §5.1; `overdue` from `overdue_after_days`). */
export type InvoiceStatusCode =
  | "draft"
  | "issued"
  | "issue_failed"
  | "sent"
  | "overdue"
  | "paid"
  | "covered_insurance"
  | "not_needed"
  | "awaiting_reconciliation"
  | "cancelled"
  | "storno"
  | "no_status";

/**
 * Why a row cannot be cancelled (`app/storno.py` `cancel_block`). `storno_document`: the row is a
 * Stornorechnung itself.
 */
export type StornoBlock =
  | "paid_not_supported"
  | "pdf_not_current"
  | "draft"
  | "already_cancelled"
  | "not_an_invoice"
  | "storno_document";

export interface InvoiceListRow {
  billing_detail_id: string;
  invoice_number: number | null;
  patient_id: number | string | null;
  patient_name: string | null;
  art: InvoiceArt;
  /** Abrechnungsmonat the row is listed under (`MMYYYY`, decision D6). */
  list_month: string | null;
  invoicing_month: string | null;
  /** ISO dates (`YYYY-MM-DD`). */
  period_start: string | null;
  period_end: string | null;
  /** Rechnungsbetrag: what the PDF shows, incl. Leistungspaket. */
  amount_cents: number;
  service_packet_cents: number;
  status: InvoiceStatusCode;
  /** ISO timestamps, staff time zone. */
  issued_at: string | null;
  sent_at: string | null;
  paid_at: string | null;
  pdf_state: PdfState;
  pdf_available: boolean;
  locked: boolean;
  /** Storno (backend PR 14). `storno`: a Stornorechnung row, its `billing_detail_id` is the `storno_id`. */
  document_type?: "invoice" | "storno";
  /** "Stornieren" is offered when true; otherwise `storno_block` says why. */
  storno_allowed?: boolean;
  storno_block?: StornoBlock | null;
  /** On a cancelled invoice: its Stornorechnung. */
  storno?: { storno_id: string; invoice_number: number; storno_date: string | null } | null;
  /** On a Stornorechnung: the invoice it cancels. */
  storno_of?: { billing_detail_id: string; invoice_number: number | null; issued_at: string | null } | null;
  /** On a korrigierte Rechnung: the `billing_detail_id` of the cancelled invoice it corrects. */
  correction_of?: string | null;
  /** On a cancelled invoice: its korrigierte Rechnung, once one exists. */
  correction_billing_detail_id?: string | null;
  /** Storno number (cancelled), cancelled invoice (Stornorechnung) or corrected invoice (korrigierte Rechnung). */
  related_invoice_number?: number | null;
  /** A late SGB XI block billed on its own (backend PR 16), else null. */
  nachberechnung?: NachberechnungView | null;
}

export interface InvoiceListTotals {
  count: number;
  amount_cents: number;
  /** Every row matching all filters except the status filter (chip counts). */
  by_status: Record<InvoiceStatusCode, { count: number; amount_cents: number }>;
}

export interface InvoiceListResponse {
  status: string;
  abrechnungsmonat: string;
  /** Digits only: invoice numbers across all months, the month filter was ignored. */
  number_search: boolean;
  page: number;
  page_size: number;
  pages: number;
  overdue_after_days: number;
  rows: InvoiceListRow[];
  totals: InvoiceListTotals;
}

/** `params` from `invoiceApiParams` (lib/invoice-list.ts). */
export async function listInvoicesAPI(params: URLSearchParams, signal?: AbortSignal): Promise<InvoiceListResponse> {
  const response = await apiFetch(`${API_BASE_URL}/invoices?${params.toString()}`, { signal });
  return ok(response, "Die Rechnungen konnten nicht geladen werden.");
}

const SAFE_CSV_NAME = /^[A-Za-z0-9._-]+\.csv$/;

/** Downloads the CSV for German Excel (D8) with the current filters. Returns the file name. */
export async function exportInvoicesCsvAPI(params: URLSearchParams): Promise<string> {
  const response = await apiFetch(`${API_BASE_URL}/invoices/export.csv?${params.toString()}`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : "Die Liste konnte nicht exportiert werden.");
  }
  const fromServer = fileNameFromContentDisposition(response.headers.get("Content-Disposition"));
  const fileName = fromServer && SAFE_CSV_NAME.test(fromServer) ? fromServer : "Rechnungen.csv";
  saveBlob(await response.blob(), fileName);
  return fileName;
}

export type InvoiceSkipReason =
  | "already_sent"
  | "already_paid"
  | "not_an_invoice"
  | "draft"
  | "pdf_outdated"
  | "pdf_missing"
  | "date_before_issue"
  | "not_found"
  | "cancelled"
  | "storno_document"
  | "changed";

export interface MarkInvoicesSentResult {
  status: string;
  billing_status: "sent";
  date: string;
  updated: { billing_detail_id: string; invoice_number: number | null; sent_at: string | null }[];
  skipped: { billing_detail_id: string; invoice_number: number | null; reason: InvoiceSkipReason }[];
}

/** Bulk "Als versendet markieren" (max. 500 ids; `date` as `YYYY-MM-DD`, not in the future). */
export async function markInvoicesSentAPI(billingDetailIds: string[], date: string): Promise<MarkInvoicesSentResult> {
  const response = await apiFetch(`${API_BASE_URL}/invoices/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ billing_detail_ids: billingDetailIds, status: "sent", date }),
  });
  return ok(response, "Die Rechnungen konnten nicht als versendet markiert werden.");
}

// ---------- Storno (backend PR 14, app/storno.py) ----------

/** A Stornorechnung. Amounts in integer cents, negative. Dates ISO, staff time zone. */
export interface StornoView {
  storno_id: string;
  invoice_number: number;
  storno_date: string | null;
  amount_cents: number;
  service_packet_cents: number;
  original_billing_detail_id: string;
  original_invoice_number: number;
  original_invoice_date: string | null;
  invoicing_month: string | null;
  list_month: string | null;
  reason: string | null;
  actor: string | null;
  pdf_state: "current" | "missing";
  pdf_available: boolean;
}

export interface CancelInvoiceResult {
  status: string;
  storno: StornoView;
  /** Set when the Storno stands but its PDF failed: `POST /invoices/storno/{id}/pdf` creates it. */
  pdf_error: string | null;
  original: { billing_detail_id: string; invoice_number: number | null; billing_status: string };
}

/**
 * "Stornieren": a Stornorechnung for an issued or sent invoice. `invoiceNumber` is the number the dialog
 * showed; a row whose number changed since is refused (409 `invoice_changed`). Other 409 codes:
 * `already_cancelled` (with `storno_invoice_number`), `not_cancellable`, `paid_not_supported`.
 */
export async function cancelInvoiceAPI(
  billingDetailId: string,
  reason: string,
  invoiceNumber: number | null
): Promise<CancelInvoiceResult> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${encodeURIComponent(billingDetailId)}/storno`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason, invoice_number: invoiceNumber }),
  });
  return ok(response, "Fehler bei /billing/detail/storno");
}

/** Creates a Stornorechnung's PDF when the first attempt failed; an existing PDF is kept. */
export async function createStornoPdfAPI(stornoId: string): Promise<{ status: string; storno: StornoView }> {
  const response = await apiFetch(`${API_BASE_URL}/invoices/storno/${encodeURIComponent(stornoId)}/pdf`, { method: "POST" });
  return ok(response, "Fehler bei /invoices/storno/pdf POST");
}

async function fetchStornoPdf(stornoId: string): Promise<Response> {
  const response = await apiFetch(`${API_BASE_URL}/invoices/storno/${encodeURIComponent(stornoId)}/pdf`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : "Das PDF konnte nicht geladen werden.");
  }
  return response;
}

function stornoFileName(header: string | null, invoiceNumber?: number | null): string {
  return invoiceFileName(header, invoiceNumber, "Stornorechnung");
}

/** Downloads a Stornorechnung's PDF under the server's name (`Stornorechnung_<Nr>_….pdf`). */
export async function downloadStornoPdfAPI(stornoId: string, invoiceNumber?: number | null): Promise<string> {
  const response = await fetchStornoPdf(stornoId);
  const fileName = stornoFileName(response.headers.get("Content-Disposition"), invoiceNumber);
  saveBlob(await response.blob(), fileName);
  return fileName;
}

/** Shows a Stornorechnung's PDF in `target` (opened on the click); without one it downloads it. */
export async function openStornoPdfAPI(
  stornoId: string,
  target: Window | null,
  invoiceNumber?: number | null
): Promise<"opened" | "downloaded"> {
  let response: Response;
  try {
    response = await fetchStornoPdf(stornoId);
  } catch (error) {
    target?.close();
    throw error;
  }
  return showPdf(response, target, stornoFileName(response.headers.get("Content-Disposition"), invoiceNumber));
}

export interface CorrectionResult extends InvoiceView {
  status: string;
  /** The new draft. */
  billing_detail_id: string;
  correction_of: string;
  invoice_number: number | null;
  billing_status: string;
  issue_error: string | null;
}

/**
 * "Korrigierte Rechnung ausstellen" for a cancelled invoice: its lines as a new draft (no number). The
 * draft is edited and issued like any other (`PUT …/services`, `POST …/regenerate-pdf`).
 * 409 `correction_exists` carries the existing draft's `billing_detail_id` and `invoice_number`.
 */
export async function createCorrectionAPI(billingDetailId: string): Promise<CorrectionResult> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${encodeURIComponent(billingDetailId)}/correction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ issue: false }),
  });
  return ok(response, "Fehler bei /billing/detail/correction");
}

// ---------- ZIP and Sammeldruck (spec Feature 2, flow 5; PR step 7) ----------

/** `zip`: one ZIP of the PDFs. `pdf`: one Sammel-PDF for printing. */
export type InvoiceFileKind = "zip" | "pdf";

/** Why a row is not in the file (`app/invoice_files.py` SKIP_REASONS). */
export type InvoiceFileSkipReason =
  | "not_found"
  | "not_an_invoice"
  | "draft"
  | "issue_failed"
  | "pdf_outdated"
  | "no_stored_path"
  | "file_missing"
  | "file_unreadable";

export interface InvoiceFileSkip {
  billing_detail_id: string;
  invoice_number: number | null;
  reason: InvoiceFileSkipReason;
  /** German text from the backend, shown as is. */
  message: string;
}

/** The list's filter as `POST /invoices/files/*` takes it (every matching row, no paging). */
export interface InvoiceFilesFilterBody {
  abrechnungsmonat: string;
  status: string[];
  art: string | null;
  q: string | null;
  patient_id: string | null;
  nur_rechnungen: boolean;
}

/** Exactly one: the selection (≤ 500 ids) or "alle gefilterten". */
export type InvoiceFilesSource = { billing_detail_ids: string[] } | { filter: InvoiceFilesFilterBody };

export interface InvoiceFilesCheck {
  status: string;
  included_count: number;
  skipped_count: number;
  /** In invoice-number order, as in the file. */
  included: { billing_detail_id: string; invoice_number: number }[];
  skipped: InvoiceFileSkip[];
  zip_file_name: string;
  pdf_file_name: string;
}

/** A refused file request. On 409 (no invoice has a PDF) `skipped` names every row and why. */
export class InvoiceFilesError extends ApiError {
  readonly skipped: InvoiceFileSkip[];
  constructor(message: string, status: number, skipped: InvoiceFileSkip[] = []) {
    super(message, status);
    this.name = "InvoiceFilesError";
    this.skipped = skipped;
  }
}

async function invoiceFilesFailure(response: Response, fallback: string): Promise<InvoiceFilesError> {
  const { message, skipped } = await readInvoiceFilesFailure(response, fallback);
  return new InvoiceFilesError(message, response.status, skipped as InvoiceFileSkip[]);
}

function invoiceFilesRequest(path: string, source: InvoiceFilesSource, signal?: AbortSignal): Promise<Response> {
  return apiFetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(source),
    signal,
  });
}

/** Which invoices a ZIP or Sammel-PDF would contain and which are skipped (with the German reason). */
export async function checkInvoiceFilesAPI(source: InvoiceFilesSource, signal?: AbortSignal): Promise<InvoiceFilesCheck> {
  const response = await invoiceFilesRequest("/invoices/files/check", source, signal);
  if (!response.ok) throw await invoiceFilesFailure(response, "Die Rechnungen konnten nicht geprüft werden.");
  return response.json();
}

export type { InvoiceFilesProgress };

export interface InvoiceFilesDownload {
  fileName: string;
  /** From `X-Invoice-Files-Included` / `-Skipped`; null when the header is missing. */
  included: number | null;
  skipped: number | null;
}

/**
 * Builds and saves the ZIP (`kind: "zip"`) or the Sammel-PDF (`"pdf"`). The server builds the file
 * first ("building"), then it streams; `onProgress` gets the received share when the size is known.
 */
export async function downloadInvoiceFilesAPI(
  kind: InvoiceFileKind,
  source: InvoiceFilesSource,
  onProgress?: (progress: InvoiceFilesProgress) => void
): Promise<InvoiceFilesDownload> {
  onProgress?.({ phase: "building" });
  const response = await invoiceFilesRequest(kind === "zip" ? "/invoices/zip" : "/invoices/merged-pdf", source);
  if (!response.ok) {
    throw await invoiceFilesFailure(
      response,
      kind === "zip" ? "Die ZIP-Datei konnte nicht erstellt werden." : "Das Sammel-PDF konnte nicht erstellt werden."
    );
  }
  const file = await readInvoiceFilesResponse(kind, response, onProgress);
  saveBlob(file.blob, file.fileName);
  return { fileName: file.fileName, included: file.included, skipped: file.skipped };
}

// ==============================
// RZH reconciliation (Entlastungsleistung)
// ==============================

export interface ReconciliationItem {
  reconciliation_item_id: string;
  section_type: string;
  reason_code: string;
  amount_cents: number;
  match_status: "matched" | "ambiguous" | "unmatched";
  match_method: string | null;
  patient_id: string | null;
  patient_name: string | null;
  matched_care_event_id: string | null;
  candidate_care_event_ids: string[] | null;
  apply_status: string;
  service_period_start: string | null;
  service_period_end: string | null;
  original_invoice_number: string | null;
  created_at: string | null;
  last_observed_batch_id: string | null;
  patient_name_raw: string | null;
  insurance_number: string | null;
  care_account: string | null;
  reason_raw: string | null;
  entlastung_available_before: number | null;
  entlastung_reference_covered: number | null;
  entlastung_reference_owed: number | null;
  entlastung_balance_after: number | null;
  already_invoiced: boolean;
  dismissed_reason: string | null;
  dismissed_at: string | null;
  dismissed_by: string | null;
}

export interface ReconciliationItemDetail {
  status: string;
  correction: {
    reconciliation_item_id: string;
    section_type: string;
    reason_code: string;
    reason_raw: string | null;
    amount_cents: number;
    rzh_transaction_number: string | null;
    original_invoice_number: string | null;
    service_period_start: string | null;
    service_period_end: string | null;
    patient_name_raw: string | null;
    insurance_number: string | null;
    care_account: string | null;
    match_status: string;
    match_method: string | null;
    apply_status: string;
    candidate_care_event_ids: string[] | null;
    created_at: string | null;
    last_observed_batch_id: string | null;
    source_file_name: string | null;
  };
  claim: {
    care_event_id: string;
    patient_id: string;
    patient_name: string | null;
    insurance_number: string | null;
    invoicing_month: string | null;
    period_start_date: string | null;
    period_end_date: string | null;
    care_account: string | null;
    sum_total: number | null;
    services: { description?: string; [key: string]: unknown }[];
    billing_detail_id: string | null;
    sum_covered: number | null;
    amount_owed: number | null;
    billing_status: string | null;
    reconciliation_status: string | null;
    confirmed_sum_covered: number | null;
    confirmed_amount_owed: number | null;
    invoice_number: number | null;
    patient_pays: number | null;
    pdf_state: PdfState | null;
  } | null;
}

export interface EligibleReconciliationInvoice {
  billing_detail_id: string;
  /** Rechnungsstatus and amount exactly as the invoice screen shows them. */
  billing_status: string;
  invoice_number: number | null;
  patient_pays: number;
  pdf_state: PdfState;
  care_event_id: string;
  patient_id: string;
  patient_name: string | null;
  service_month: string;
  period_start_date: string | null;
  period_end_date: string | null;
  confirmed_amount_owed: number;
  reconciliation_status: string;
}
export interface InvoiceCandidate extends EligibleReconciliationInvoice { amount_owed: number; sum_covered: number; selection_required: boolean; }

export interface EntlastungReplayResult {
  patient_id: string;
  target_month: string;
  requires_checkpoint_review: boolean;
  checkpoint_review_delta: number;
  [key: string]: unknown;
}

export interface ReconciliationParseResult {
  status: "parsed" | "incomplete";
  batch_id: string;
  parsed_items: number;
  matched_items: number;
  manual_review_items: number;
  financial_effects_applied: false;
}

export interface ReconciliationBatch {
  batch_id: string;
  source_file_name: string;
  parse_status: "registered" | "parsed" | "incomplete";
  item_count: number;
  matched_count: number;
  manual_review_count: number;
  warnings: string[] | null;
  notes?: string[] | null;
  parser_versions: string[] | null;
  created_at: string | null;
  last_parsed_at: string | null;
  /** R3: the name staff gave the file (backend PR 15); absent before. */
  display_name?: string | null;
  /** R3: Abrechnungsmonat `MMYYYY` of the file's import; null without an import. */
  abrechnungsmonat?: string | null;
}

// ---------- GET /reconciliation/cases?monat= (backend PR 15, read-only) ----------

export type ReconciliationCaseType =
  | "reported_twice"
  | "not_billable"
  | "patient_not_found"
  | "several_profiles"
  | "entry_not_found"
  | "several_entries"
  | "already_invoiced"
  | "entry_already_confirmed"
  | "amount_mismatch"
  | "name_differs"
  | "private_share";

/** One Entlastungsleistung a case can be assigned to (`choose_entry` alternatives). */
export interface ReconciliationCaseEntry {
  care_event_id: string;
  patient_id: string | null;
  period_start_date: string | null;
  period_end_date: string | null;
  /** `MMYYYY` */
  leistungsmonat: string | null;
  source_invoice_number: string | null;
  billed_cents: number | null;
}

/**
 * A suggested answer or an alternative. Actions map to existing endpoints:
 * `confirm_private_amount` (match first when `requires_match`), `dismiss`,
 * `choose_patient` / `choose_entry` (then match), `wait` (retry matching),
 * `set_insurance_number` / `create_patient` (patient update/create, then retry).
 */
export type ReconciliationCaseAction =
  | { action: "confirm_private_amount"; care_event_id: string; requires_match: boolean; enabled: boolean; disabled_reason?: string }
  | { action: "dismiss"; reason_text: string; enabled?: boolean }
  | { action: "wait"; requires_match?: boolean; enabled?: boolean }
  | { action: "choose_patient"; patient_id?: string; display_name?: string | null; requires_match?: boolean; enabled?: boolean }
  | ({ action: "choose_entry"; requires_match?: boolean; enabled?: boolean } & Partial<ReconciliationCaseEntry>)
  | {
      action: "set_insurance_number";
      patient_id: string;
      display_name: string | null;
      insurance_number: string;
      current_insurance_number: string | null;
      requires_match?: boolean;
      enabled?: boolean;
    }
  | { action: "create_patient"; name: string | null; insurance_number: string | null; requires_match?: boolean; enabled?: boolean };

export interface ReconciliationCase {
  reconciliation_item_id: string;
  case_type: ReconciliationCaseType;
  reason_code: string | null;
  patient_id: string | null;
  display_name: string | null;
  /** `MMYYYY` */
  leistungsmonat: string | null;
  /** What the patient would pay: |Absetzung|, positive cents. */
  amount_cents: number;
  match_status: string | null;
  matched_care_event_id: string | null;
  file: { batch_id: string | null; display_name: string | null };
  facts: {
    reason_code: string | null;
    reason_raw: string | null;
    rzh_amount_cents: number;
    service_period_start: string | null;
    service_period_end: string | null;
    original_invoice_number: string | null;
    patient_name_raw: string | null;
    insurance_number: string | null;
    name_check: "same" | "differs" | "unknown" | string;
    current_entlastung_method: boolean;
    billed_cents: number | null;
    paid_by_kasse_cents: number | null;
    billing_detail_id: string | null;
    billing_status: string | null;
    invoice_number: number | string | null;
    /** 2026 reference balance after this entry ("Restguthaben laut App"); null otherwise. */
    entlastung_balance_after_cents: number | null;
    /** entry_not_found: whether any Entlastungsleistung of that Leistungsmonat is imported. */
    entlastung_month_imported: boolean | null;
    duplicate_of_item_id?: string;
    controlling_item_id?: string;
  };
  suggestion: ReconciliationCaseAction;
  alternatives: ReconciliationCaseAction[];
  created_at: string | null;
}

export interface ReconciliationCaseFile {
  import_id: string | null;
  batch_id: string | null;
  display_name: string | null;
  abrechnungsmonat: string;
  parse_status: string | null;
  item_count: number;
  warnings_count: number;
  needs_review: boolean;
}

/** What the automatic rules A2-A4 would do. Only reported (`applied: false`) until backend step 3. */
export interface ReconciliationAutoSettled {
  rule: "A2" | "A3" | "A4";
  reconciliation_item_id: string;
  related_item_id?: string | null;
  action: "dismiss" | "match";
  reason_text?: string;
  care_event_id?: string;
  closes_case: boolean;
  applied: boolean;
}

export interface ReconciliationCases {
  status: string;
  monat: string;
  files: ReconciliationCaseFile[];
  counts: { absetzungen: number; decided: number; open: number; auto_settled: number; cases: number };
  cases: ReconciliationCase[];
  auto_settled: ReconciliationAutoSettled[];
  auto_settle_applied: boolean;
  financial_effects_applied: boolean;
}

export async function getReconciliationCasesAPI(month: string): Promise<ReconciliationCases> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/cases?monat=${encodeURIComponent(month)}`);
  return ok(response, "Der RZH-Stand konnte nicht geladen werden");
}

export async function registerReconciliationSourceAPI(fileName: string): Promise<{
  status: "registered" | "already_registered";
  batch_id: string;
  parse_status: string;
  financial_effects_applied: false;
}> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/register-source`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_name: fileName }),
  });
  return ok(response, "Fehler beim Registrieren der RZH-Quelle");
}

export async function parseReconciliationSourceAPI(fileName: string): Promise<ReconciliationParseResult> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/parse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_name: fileName }),
  });
  return ok(response, "Fehler beim Auswerten der RZH-Abrechnung");
}

export async function listReconciliationBatchesAPI(): Promise<{ status: string; batches: ReconciliationBatch[] }> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/batches`);
  return ok(response, "Fehler beim Laden der RZH-Quellen");
}

export async function retryReconciliationMatchingAPI(): Promise<{
  status: "completed";
  rescanned: number;
  newly_matched: number;
  still_unresolved: number;
  financial_effects_applied: false;
}> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/retry-matching`, { method: "POST" });
  return ok(response, "Fehler beim erneuten Zuordnen der RZH-Prüffälle");
}

export async function listReconciliationItemsAPI(filters: {
  matchStatus?: string;
  applyStatus?: string;
} = {}): Promise<{ status: string; items: ReconciliationItem[] }> {
  const params = new URLSearchParams();
  if (filters.matchStatus) params.set("match_status", filters.matchStatus);
  if (filters.applyStatus) params.set("apply_status", filters.applyStatus);
  const suffix = params.size ? `?${params.toString()}` : "";
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/items${suffix}`);
  return ok(response, "Fehler beim Laden der RZH-Prüffälle");
}

export async function getReconciliationItemDetailAPI(reconciliationItemId: string): Promise<ReconciliationItemDetail> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/items/${reconciliationItemId}/detail`);
  return ok(response, "Fehler beim Laden der Prüffall-Details");
}

export async function manuallyMatchReconciliationItemAPI(
  reconciliationItemId: string,
  careEventId: string
): Promise<{ status: string; care_event_id: string; financial_effects_applied: false }> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/items/${reconciliationItemId}/match`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ care_event_id: careEventId }),
  });
  return ok(response, "Fehler beim manuellen Zuordnen des RZH-Prüffalls");
}

export async function confirmReconciliationPrivateAmountAPI(
  reconciliationItemId: string
): Promise<{ status: string; billing_detail_id: string; confirmed_amount_owed: number; ledger_effects_applied: false }> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/items/${reconciliationItemId}/confirm-private-amount`, {
    method: "POST",
  });
  return ok(response, "Fehler beim Bestätigen des Privatanteils");
}

export async function dismissReconciliationItemAPI(
  reconciliationItemId: string,
  reason: string
): Promise<{ status: string; reconciliation_item_id: string; financial_effects_applied: false }> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/items/${reconciliationItemId}/dismiss`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  return ok(response, "Fehler beim Abschließen ohne Aktion");
}

export async function getInvoiceCandidatesAPI(): Promise<{ status: string; candidates: InvoiceCandidate[] }> {
  return ok(await apiFetch(`${API_BASE_URL}/reconciliation/invoice-candidates`), "Fehler beim Laden der Rechnungsauswahl");
}
export async function approveInvoiceCandidatesAPI(billingDetailIds: string[]): Promise<{ status: string; approved_billing_detail_ids: string[]; ledger_effects_applied: false }> {
  return ok(await apiFetch(`${API_BASE_URL}/reconciliation/invoice-candidates/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ billing_detail_ids: billingDetailIds }) }), "Fehler beim Freigeben der Rechnungsauswahl");
}


// ---------- the month's Entlastung invoices in one click (backend PR 19, app/entlastung_issuance.py) ----------

/** One released Privatanteil still to issue (a draft, or a failed issue that keeps its number). */
export interface EntlastungDraft extends InvoiceView {
  billing_detail_id: string;
  care_event_id: string;
  patient_id: string;
  patient_name: string;
  /** MMYYYY of the service (Leistungsmonat). */
  leistungsmonat: string | null;
  period_start_date: string | null;
  period_end_date: string | null;
  /** Abrechnungsmonat of the RZH file that carried the Absetzung. */
  file_month: string | null;
  /** RZH reason of the Absetzung, e.g. `DIRECT_PAYMENT`. */
  reason_code: string | null;
  /** Set after a failed issue: issuing again keeps it. */
  invoice_number: number | null;
  issue_failed: boolean;
  /** A korrigierte Rechnung of a cancelled Entlastung invoice. */
  correction_of: string | null;
  amount_cents: number;
}

export interface EntlastungDrafts {
  status: string;
  invoicing_month: string;
  candidates: EntlastungDraft[];
  count: number;
  total_cents: number;
}

export type EntlastungIssueReason = "not_ready" | "issued_meanwhile" | "not_eligible" | "render_failed";

export interface EntlastungIssueRow {
  billing_detail_id: string;
  /** Null when numbering itself failed. */
  invoice_number: number | null;
  patient_name: string;
  leistungsmonat: string | null;
  amount_cents: number;
  /** Month the invoice list shows it under (D6). */
  list_month: string | null;
  /** Failed and skipped rows only. */
  reason_code?: EntlastungIssueReason;
  reason?: string;
}

export interface EntlastungIssueAllResult {
  status: string;
  invoicing_month: string;
  total_cases: number;
  generated: number;
  failed: number;
  skipped: number;
  issued: EntlastungIssueRow[];
  issued_total_cents: number;
  failed_rows: EntlastungIssueRow[];
  skipped_rows: EntlastungIssueRow[];
}

/** Read-only: the month's released Entlastung Privatanteile still to issue, with count and total. */
export async function listEntlastungDraftsAPI(month: string): Promise<EntlastungDrafts> {
  const response = await apiFetch(
    `${API_BASE_URL}/reconciliation/entlastung-invoices/drafts?abrechnungsmonat=${encodeURIComponent(month)}`
  );
  return ok(response, "Fehler beim Laden der freigegebenen Privatanteile");
}

/** Issues exactly the rows the confirm dialog listed (others come back in `skipped_rows`). */
export async function issueAllEntlastungInvoicesAPI(month: string, billingDetailIds: string[]): Promise<EntlastungIssueAllResult> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/entlastung-invoices/issue-all`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat: month, billing_detail_ids: billingDetailIds }),
  });
  return ok(response, "Fehler beim Ausstellen der Entlastungsrechnungen");
}

export async function replayEntlastungDryRunAPI(
  patientId: string,
  targetMonth: string
): Promise<EntlastungReplayResult> {
  const response = await apiFetch(`${API_BASE_URL}/entlastung/replay/dry-run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ patient_id: patientId, target_month: targetMonth }),
  });
  return ok(response, "Fehler beim Entlastungsleistungs-Trockenlauf");
}

export interface EntlastungCheckpointPreview {
  reconciliation_item_id: string;
  patient_id: string;
  care_event_id: string;
  already_applied: boolean;
  checkpoint_delta: number;
  current_remaining_amount: number | null;
  current_used_amount: number | null;
  current_credited_through_month: string | null;
  proposed_remaining_amount: number;
  proposed_used_amount: number;
  proposed_credited_through_month: string;
}

export async function previewEntlastungCheckpointAPI(reconciliationItemId: string): Promise<EntlastungCheckpointPreview> {
  const response = await apiFetch(`${API_BASE_URL}/entlastung/checkpoints/${reconciliationItemId}/preview`);
  return ok(response, "Fehler bei der Checkpoint-Vorschau");
}

export async function applyEntlastungCheckpointAPI(reconciliationItemId: string): Promise<{
  status: "applied" | "already_applied";
  reconciliation_item_id: string;
  replay_run_id?: string;
  checkpoint_delta?: number;
  before_remaining_amount?: number;
  after_remaining_amount?: number;
}> {
  const response = await apiFetch(`${API_BASE_URL}/entlastung/checkpoints/${reconciliationItemId}/apply`, {
    method: "POST",
  });
  return ok(response, "Fehler beim Anwenden des Ledger-Checkpoints");
}

// ==============================
// Analytics
// ==============================

export interface AnalyticsPatient {
  id: string;
  name: string;
}

export interface MonthAmountRow {
  month: string;
  invoice_count: number;
  total_amount: number;
}

export interface BillingSummaryRow {
  month: string;
  SGBXI: number;
  Entleistung: number;
  "SGB V": number;
  Verhinderungspflege: number;
  Beratungsbesuche: number;
  [key: string]: string | number;
}

export interface HistogramRow {
  month: string;
  SGBXI: number;
  Entleistung: number;
}

export async function getAnalyticsPatientsAPI(): Promise<{ status: string; patients: AnalyticsPatient[] }> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/patients`);
  return ok(response, "Fehler bei /analytics/patients");
}

export async function getBillingSummaryAPI(): Promise<{ status: string; data: BillingSummaryRow[] }> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/billing-summary`);
  return ok(response, "Fehler bei /analytics/billing-summary");
}

export async function getPatientHistogramAPI(
  patientId: string
): Promise<{ status: string; chart_data: { data: HistogramRow[] } }> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/patient/${patientId}/histogram`);
  return ok(response, "Fehler bei /analytics/patient/histogram");
}

export type AnalyticsDomain = "sgbv" | "verhinderungspflege" | "sgbxi" | "consultations" | "ausbildungspauschale";

export async function getAnalyticsOverviewAPI(domain: AnalyticsDomain): Promise<{ status: string; data: MonthAmountRow[] }> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/${domain}`);
  return ok(response, `Fehler bei /analytics/${domain}`);
}

export async function getAnalyticsByPatientAPI(
  domain: AnalyticsDomain,
  patientId: string
): Promise<{ status: string; data: MonthAmountRow[] }> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/${domain}/patient/${patientId}`);
  return ok(response, `Fehler bei /analytics/${domain}/patient`);
}

export interface LeistungscodeRow {
  service_code: string;
  service_description: string;
  quantity: number;
}

export interface LeistungscodeMonth {
  label: string;
  rows: LeistungscodeRow[];
}

export interface LeistungscodeYearData {
  months: Record<string, LeistungscodeMonth>;
  total: LeistungscodeRow[];
}

export type LeistungscodeData = Record<string, LeistungscodeYearData>;

export async function getSgbxiLeistungscodesAPI(): Promise<{ status: string; data: LeistungscodeData }> {
  const response = await apiFetch(`${API_BASE_URL}/analytics/sgbxi-leistungscodes`);
  return ok(response, "Fehler bei /analytics/sgbxi-leistungscodes");
}

// ==============================
// Dashboard (GET /dashboard/summary, dashboard.md §6)
// ==============================

export type ImportMode = "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";

export interface DashboardImportModeSummary {
  imported: boolean;
  committed: number;
  duplicates: number;
  /** Open failures of the newest run of `import_id` (its failures list and retry). */
  failed_open: number;
  /** Open failures over every file of the month (a section printed in two files counts once). Backend PR 13. */
  failed_open_month?: number;
  /** Entries of this account held back as same-period conflicts. Backend PR 13. */
  same_period_conflicts?: number;
  /**
   * The import job these counts come from (`GET /imports/{id}/failures?mode=`,
   * `POST /retry_failed`). Null before any run of this account.
   */
  import_id?: string | null;
}

/** One account of one file of the month (`import.files[].modes`). */
export interface DashboardImportFileMode {
  /** This account ran on this file. */
  imported: boolean;
  /** Sections the newest run on this file recognised as already stored. */
  duplicates: number;
  /** Open failed sections of the newest run on this file (`GET /imports/{import_id}/failures?mode=`). */
  failed_open: number;
}

/**
 * The file as RZH evidence: "parsed", "incomplete", "failed", "registered"
 * (not evaluated yet); `null` on the file when it was never registered.
 */
export type RzhFileParseStatus = "parsed" | "incomplete" | "failed" | "registered";

/**
 * One file (import job) of the month. RZH sometimes returns an
 * Abrechnungsmonat in two files (two batches); both count. Backend PR 13.
 */
export interface DashboardImportFile {
  import_id: string;
  /** Stored name (for `process_pdf` and `/reconciliation/parse`). */
  file_name: string;
  /** The original upload name, shown to staff. */
  display_name: string;
  uploaded_at: string | null;
  last_run_at: string | null;
  /** Sections first stored from this file; `null` when older events can't be attributed to a file. */
  committed: number | null;
  modes: Record<ImportMode, DashboardImportFileMode>;
  rzh_parse_status: RzhFileParseStatus | null;
  rzh_items: number;
  /** Entries this file brought in that are held back as same-period conflicts. */
  same_period_conflicts?: number;
}

/** An entry held back because another file of the month bills the same patient, account and period differently (ids only). */
export interface DashboardSamePeriodConflict {
  care_event_id: string;
  mode: ImportMode | null;
  source_import_id: string | null;
  conflicts_with: string[];
}

export interface DashboardRzhCounts {
  decision_needed: number;
  unmatched: number;
  overdue: number;
}

/**
 * Counts, cents, timestamps and the statement file name only: the endpoint
 * returns no personal data. A section the backend could not compute is
 * `null` and named in `errors`; the dashboard shows "Nicht verfügbar" for it.
 */
export interface DashboardSummary {
  /** `MMYYYY` */
  month: string;
  generated_at: string;
  /** `null` when that section failed (named in `errors`). */
  months_with_import: string[] | null;
  /**
   * Older months (newest first, last 12) that still have drafts, held-back
   * late blocks or failed issues (billing-rules-proposal §4). Optional.
   */
  unfinished_months?: string[] | null;
  import: {
    last_import_at: string | null;
    /** The newest job of the month, also one that was only prepared. */
    import_id?: string | null;
    /** Stored name of that job's file (for `process_pdf`). */
    file_name: string | null;
    /** The original upload name, shown to staff. */
    display_name?: string | null;
    /** Month totals over every file of the month. */
    modes: Record<ImportMode, DashboardImportModeSummary>;
    /** Number of files of the month. Backend PR 13; absent before. */
    file_count?: number;
    /** Every file of the month, oldest upload first. Backend PR 13; absent before. */
    files?: DashboardImportFile[];
    /** Entries held back as same-period conflicts (staff keep one). Backend PR 13. */
    same_period_conflict_count?: number;
    same_period_conflicts?: DashboardSamePeriodConflict[];
  } | null;
  rzh: {
    month: DashboardRzhCounts & {
      /** `null` when the import file cannot be compared with the RZH batches. */
      statement_registered: boolean | null;
      files_needing_review: number;
    };
    all: DashboardRzhCounts & { open: number };
  } | null;
  corrections: {
    sgbxi_unprepared: number;
    late_blocks_held_back: number;
    /** SGB XI entries held back as same-period conflicts. Backend PR 13. */
    same_period_held_back?: number;
    /** Held-back late blocks of the month billed as a Nachberechnung / closed without invoice. Backend PR 16. */
    late_blocks_nachberechnung?: number;
    late_blocks_closed?: number;
    drafts: number;
  } | null;
  invoices: {
    issued: number;
    issued_total_cents: number;
    last_issued_at: string | null;
    issue_failed: number;
    /** Issued, unsent invoices whose lines were edited after their PDF was created. */
    pdf_outdated?: number;
    entlastung_confirmed_ready: number;
    /** Cancelled invoices of the month (not in `issued`). Backend PR 14; absent before. */
    cancelled?: number;
    cancelled_total_cents?: number;
    /** Stornorechnungen listed under the month (negative total). Backend PR 14. */
    storno_documents?: number;
    storno_total_cents?: number;
  } | null;
  receivables: {
    issued_not_sent: number;
    sent_unpaid: number;
    sent_unpaid_total_cents: number;
    overdue: number;
    overdue_after_days: number;
  } | null;
  /**
   * Step 1, SGB V row (Verordnungen spec §9.6/§9.12): counts only, the summary
   * never carries names (rows: `getVerordnungCheckAPI`). Absent on backends
   * without the check; `null` when that section failed.
   */
  verordnung_check?: VerordnungCheckCounts | null;
  errors?: string[];
}

export async function getDashboardSummaryAPI(month: string): Promise<DashboardSummary> {
  const response = await apiFetch(`${API_BASE_URL}/dashboard/summary?month=${encodeURIComponent(month)}`);
  return ok(response, "Der Stand konnte nicht geladen werden");
}

// ==============================
// Verordnungen (spec verordnungen-whatsapp-agent.md §9.12, phase 2)
// ==============================

/** BR-3: computed by the backend from the dates (Europe/Berlin); never stored. */
export type VerordnungStatus = "gueltig" | "laeuft_bald_ab" | "abgelaufen";

/**
 * One Verordnung line (BR-1): one Leistung of one form. Lines of the same
 * photo share `form_id`. Read-only in the staff app; corrections happen in the chat.
 */
export interface VerordnungLine {
  verordnung_id: string;
  form_id: string | null;
  /** Null while the line is not linked to a patient profile (§9.5). */
  patient_id: string | number | null;
  /** The profile's name, else the name as confirmed in the chat. */
  patient_name: string;
  linked: boolean;
  /** Masked only (BR-11), e.g. `…4567`. */
  kvnr_masked: string;
  /** BR-2 key (`kompression`, …); null on lines saved without one. */
  leistung_key: string | null;
  /** Display label ("Kompression"); for `sonstige` the text as written. */
  leistung: string;
  leistung_text: string;
  /** `2× täglich`, `wöchentlich`, the text as written, or empty. */
  haeufigkeit: string;
  /** `YYYY-MM-DD`, inclusive. */
  valid_from: string;
  valid_to: string;
  status: VerordnungStatus;
  status_label: string;
  /** `valid_to − today` in days. */
  rest_days: number;
  starts_in_future: boolean;
  /** Empty when not read from the form. */
  arzt: string;
  krankenkasse: string;
  /** A photo is stored and not deleted yet (§9.10). */
  has_photo: boolean;
  no_follow_up: boolean;
  confirmed_at: string | null;
  /** False for a line a Folgeverordnung replaced (only in the Verlauf). */
  current: boolean;
}

export interface VerordnungList {
  today: string;
  counts: { alle: number } & Record<VerordnungStatus, number>;
  /** Current lines per patient and Leistung (BR-4), sorted by `valid_to`. */
  items: VerordnungLine[];
}

/** GET /verordnungen: the current lines (BR-4). Status filter and name search happen here, not in the URL. */
export async function listVerordnungenAPI(): Promise<VerordnungList> {
  const response = await apiFetch(`${API_BASE_URL}/verordnungen`, { cache: "no-store" });
  return ok(response, "Fehler bei /verordnungen");
}

/** The patient's lines, replaced ones included (`current: false`), newest start first. */
export interface VerordnungVerlauf {
  today: string;
  patient_id: string | number | null;
  patient_name: string;
  kvnr_masked: string;
  items: VerordnungLine[];
}

/** GET /verordnungen/{id}/verlauf: every line of that line's patient; 404 "Verordnung nicht gefunden." */
export async function getVerordnungVerlaufAPI(verordnungId: string): Promise<VerordnungVerlauf> {
  const response = await apiFetch(`${API_BASE_URL}/verordnungen/${encodeURIComponent(verordnungId)}/verlauf`, {
    cache: "no-store",
  });
  return ok(response, "Fehler bei /verordnungen/verlauf");
}

/** The click could not open a tab (pop-up blocker): nothing was loaded. */
export const FOTO_POPUP_BLOCKED = "Das Foto konnte nicht in einem neuen Tab geöffnet werden. Bitte Pop-ups für diese Seite erlauben.";

/**
 * Opens an empty tab for the photo. Must run synchronously in the click
 * handler, or the browser blocks it as a pop-up. The tab gets no `opener`
 * (like `noopener`), but this page keeps its handle to load the image into it.
 * Null when the browser blocked the tab.
 */
export function openFotoTab(): Window | null {
  const target = window.open("", "_blank");
  if (target) target.opener = null;
  return target;
}

/**
 * GET /verordnungen/{id}/foto (JWT, `no-store`), shown in `target`, the tab
 * from `openFotoTab`. The image is never cached or kept beyond that tab.
 */
export async function openVerordnungFotoAPI(verordnungId: string, target: Window): Promise<void> {
  let url: string;
  try {
    const response = await apiFetch(`${API_BASE_URL}/verordnungen/${encodeURIComponent(verordnungId)}/foto`, { cache: "no-store" });
    if (!response.ok) {
      throw new ApiError(
        response.status === 404 ? "Zu dieser Verordnung ist kein Foto gespeichert." : "Das Foto konnte nicht geladen werden.",
        response.status,
        null,
        null,
        "Fehler bei /verordnungen/foto",
      );
    }
    url = URL.createObjectURL(await response.blob());
  } catch (error) {
    target.close();
    throw error;
  }
  // Closed meanwhile: the user no longer wants it.
  if (target.closed) {
    URL.revokeObjectURL(url);
    return;
  }
  target.location.href = url;
  // The tab keeps the loaded image; the URL is only needed for a reload.
  window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
}

/** `verordnung_check` in GET /dashboard/summary: counts only. */
export interface VerordnungCheckCounts {
  /** False while `VERORDNUNG_CHECK_FROM` is unset (check off). */
  enabled: boolean;
  check_from: string | null;
  patients_checked: number;
  patients_with_gaps: number;
}

/** One patient with SGB V days in the month that no Verordnung covers (BR-8, §9.6). */
export interface VerordnungGap {
  patient_id: string | number | null;
  patient_name: string;
  /** `keine_verordnung`: no line recorded at all. */
  kind: "luecken" | "keine_verordnung";
  uncovered_days: number;
  /** Merged uncovered day ranges, `YYYY-MM-DD`, inclusive. */
  gaps: { from: string; to: string }[];
  /** Ready German text of AC 8/9: `ohne gültige Verordnung: 21.12.–24.12.2026` / `Keine Verordnung erfasst`. */
  hinweis: string;
}

export interface VerordnungCheck {
  invoicing_month: string;
  enabled: boolean;
  check_from: string | null;
  patients_checked: number;
  /** Patients with at least one uncovered day. */
  count: number;
  /** Sorted by name. */
  rows: VerordnungGap[];
}

/** GET /verordnungen/check?monat=MMJJJJ: the rows (with names) for step 1. */
export async function getVerordnungCheckAPI(month: string): Promise<VerordnungCheck> {
  const response = await apiFetch(`${API_BASE_URL}/verordnungen/check?monat=${encodeURIComponent(month)}`, {
    cache: "no-store",
  });
  return ok(response, "Fehler bei /verordnungen/check");
}
