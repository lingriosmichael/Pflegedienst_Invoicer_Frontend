import { API_BASE_URL } from "./config";
import { getToken, clearToken } from "./auth";
import { errorText } from "./error-text.ts";
import { fileNameFromContentDisposition, invoiceFileName } from "./invoice-file-name.ts";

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

export async function reimportPdfAPI(params: {
  filename: string;
  abrechnungsmonat: string;
  import_mode: string;
}): Promise<ProcessResult> {
  const form = new FormData();
  form.append("filename", params.filename);
  form.append("abrechnungsmonat", params.abrechnungsmonat);
  form.append("import_mode", params.import_mode);
  const response = await apiFetch(`${API_BASE_URL}/reimport_pdf`, { method: "POST", body: form });
  return ok(response, "Fehler bei /reimport_pdf");
}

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
  if (!target || target.closed) {
    saveBlob(await response.blob(), invoiceFileName(response.headers.get("Content-Disposition"), invoiceNumber));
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
  | "no_status";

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
  // 413/422 carry a German string; 409 an object with `message` and `skipped`. FastAPI's own
  // validation body (a list) and anything else fall back to the generic text.
  let message = fallback;
  let skipped: InvoiceFileSkip[] = [];
  try {
    const detail = (await response.json())?.detail;
    if (typeof detail === "string") {
      message = detail;
    } else if (detail && typeof detail === "object" && typeof detail.message === "string") {
      message = detail.message;
      if (Array.isArray(detail.skipped)) skipped = detail.skipped;
    }
  } catch {
    // Not JSON: keep the fallback.
  }
  return new InvoiceFilesError(message, response.status, skipped);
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

export type InvoiceFilesProgress = { phase: "building" } | { phase: "loading"; percent: number | null };

export interface InvoiceFilesDownload {
  fileName: string;
  /** From `X-Invoice-Files-Included` / `-Skipped`; null when the header is missing. */
  included: number | null;
  skipped: number | null;
}

const SAFE_FILE_NAME: Record<InvoiceFileKind, RegExp> = {
  zip: /^[A-Za-z0-9._-]+\.zip$/,
  pdf: /^[A-Za-z0-9._-]+\.pdf$/,
};
const FALLBACK_FILE_NAME: Record<InvoiceFileKind, string> = {
  zip: "Rechnungen.zip",
  pdf: "Sammeldruck_Rechnungen.pdf",
};

function headerCount(response: Response, name: string): number | null {
  const value = response.headers.get(name);
  const n = value === null ? NaN : Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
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
  const size = headerCount(response, "Content-Length");
  const chunks: BlobPart[] = [];
  if (response.body) {
    const reader = response.body.getReader();
    let received = 0;
    let lastPercent = -1;
    onProgress?.({ phase: "loading", percent: size ? 0 : null });
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      const percent = size ? Math.min(100, Math.floor((received / size) * 100)) : null;
      if (percent !== null && percent !== lastPercent) {
        lastPercent = percent;
        onProgress?.({ phase: "loading", percent });
      }
    }
  } else {
    chunks.push(await response.blob());
  }
  const fromServer = fileNameFromContentDisposition(response.headers.get("Content-Disposition"));
  const fileName = fromServer && SAFE_FILE_NAME[kind].test(fromServer) ? fromServer : FALLBACK_FILE_NAME[kind];
  saveBlob(new Blob(chunks, { type: kind === "zip" ? "application/zip" : "application/pdf" }), fileName);
  return {
    fileName,
    included: headerCount(response, "X-Invoice-Files-Included"),
    skipped: headerCount(response, "X-Invoice-Files-Skipped"),
  };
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

export async function getEligibleReconciliationInvoicesAPI(): Promise<{
  status: string;
  invoices: EligibleReconciliationInvoice[];
}> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/eligible-invoices`);
  return ok(response, "Fehler beim Laden bestätigter Privatrechnungen");
}
export async function getInvoiceCandidatesAPI(): Promise<{ status: string; candidates: InvoiceCandidate[] }> {
  return ok(await apiFetch(`${API_BASE_URL}/reconciliation/invoice-candidates`), "Fehler beim Laden der Rechnungsauswahl");
}
export async function approveInvoiceCandidatesAPI(billingDetailIds: string[]): Promise<{ status: string; approved_billing_detail_ids: string[]; ledger_effects_applied: false }> {
  return ok(await apiFetch(`${API_BASE_URL}/reconciliation/invoice-candidates/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ billing_detail_ids: billingDetailIds }) }), "Fehler beim Freigeben der Rechnungsauswahl");
}

export async function issueEligibleReconciliationInvoiceAPI(billingDetailId: string): Promise<{
  status: "generated" | "already_generated";
  billing_detail_id: string;
  invoice_number: number | null;
}> {
  const response = await apiFetch(`${API_BASE_URL}/reconciliation/eligible-invoices/${billingDetailId}/issue`, {
    method: "POST",
  });
  return ok(response, "Fehler beim Erstellen der bestätigten Privatrechnung");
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
  failed_open: number;
  /**
   * The import job these counts come from (`GET /imports/{id}/failures?mode=`,
   * `POST /retry_failed`). Null before any run of this account.
   */
  import_id?: string | null;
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
    modes: Record<ImportMode, DashboardImportModeSummary>;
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
  } | null;
  receivables: {
    issued_not_sent: number;
    sent_unpaid: number;
    sent_unpaid_total_cents: number;
    overdue: number;
    overdue_after_days: number;
  } | null;
  errors?: string[];
}

export async function getDashboardSummaryAPI(month: string): Promise<DashboardSummary> {
  const response = await apiFetch(`${API_BASE_URL}/dashboard/summary?month=${encodeURIComponent(month)}`);
  return ok(response, "Der Stand konnte nicht geladen werden");
}
