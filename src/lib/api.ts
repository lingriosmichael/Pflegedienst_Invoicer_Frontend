import { API_BASE_URL } from "./config";
import { getToken, clearToken } from "./auth";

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

async function ok(response: Response, context: string) {
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`${context}: ${text || response.statusText}`);
  }
  return response.json();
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
    throw new Error("Benutzername oder Passwort ist falsch.");
  }
  const data = await response.json();
  return data.access_token as string;
}

// ==============================
// Upload / import flow
// ==============================

export async function uploadPdfAPI(file: File): Promise<{ status: string; filename: string }> {
  const form = new FormData();
  form.append("file", file, file.name);
  const response = await apiFetch(`${API_BASE_URL}/upload_pdf`, { method: "POST", body: form });
  return ok(response, "Fehler bei /upload_pdf");
}

export async function preparePdfAPI(params: {
  file_name: string;
  abrechnungsmonat: string;
  mode?: string;
}): Promise<{ status: string; file_name: string; imported_chunks: number }> {
  const response = await apiFetch(`${API_BASE_URL}/prepare_pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return ok(response, "Fehler bei /prepare_pdf");
}

export async function processPdfAPI(params: {
  file_name: string;
  abrechnungsmonat: string;
  mode: "sgbxi" | "sgbv" | "verhinderungspflege" | "entleistung";
}): Promise<{ status: string; mode: string; imported_chunks: number }> {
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
}): Promise<{ status: string; filename: string; inserted: number; mode: string; abrechnungsmonat: string }> {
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

interface GenerateResult {
  status: string;
  message: string;
  abrechnungsmonat: string;
  generated: number;
  total_cases: number;
  failed: number;
}

export async function generateInvoicesAPI(abrechnungsmonat: string): Promise<GenerateResult> {
  const response = await apiFetch(`${API_BASE_URL}/generate_invoices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat }),
  });
  return ok(response, "Fehler bei /generate_invoices");
}

export async function regenerateInvoicesAPI(abrechnungsmonat: string): Promise<GenerateResult> {
  const response = await apiFetch(`${API_BASE_URL}/regenerate_invoices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat }),
  });
  return ok(response, "Fehler bei /regenerate_invoices");
}

export async function markReadyAPI(invoicing_month: string, only_positive = false) {
  const response = await apiFetch(`${API_BASE_URL}/mark_ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoicing_month, only_positive }),
  });
  return ok(response, "Fehler bei /mark_ready");
}

export async function markReadyLegacyAPI(invoicing_month: string, only_positive = false) {
  const response = await apiFetch(`${API_BASE_URL}/mark_ready_legacy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoicing_month, only_positive }),
  });
  return ok(response, "Fehler bei /mark_ready_legacy");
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
}

export async function listPatientsAPI(): Promise<{ status: string; patients: Patient[] }> {
  const response = await apiFetch(`${API_BASE_URL}/patients`);
  return ok(response, "Fehler bei /patients");
}

export async function createPatientAPI(patient: Partial<Patient>): Promise<{ status: string; patient_id: string }> {
  const response = await apiFetch(`${API_BASE_URL}/patient`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  return ok(response, "Fehler bei /patient POST");
}

export async function updatePatientAPI(patientId: number | string, patient: Partial<Patient>): Promise<{ status: string }> {
  const response = await apiFetch(`${API_BASE_URL}/patient/${patientId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  return ok(response, "Fehler bei /patient PUT");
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

export interface BillingDetail {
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

export async function getBillingDetailServicesAPI(billingDetailId: string): Promise<{
  status: string;
  billing_detail_id: string;
  care_event_id: string;
  services: ServiceItem[];
  sum_covered: number;
  sum_total: number;
}> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/services`);
  return ok(response, "Fehler bei /billing/detail/services GET");
}

export async function updateBillingDetailServicesAPI(
  billingDetailId: string,
  services: ServiceItem[],
  sumCovered?: number
): Promise<{ status: string; message: string; sum_total: number; sum_covered: number; services_count: number }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/services`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ services, sum_covered: sumCovered }),
  });
  return ok(response, "Fehler bei /billing/detail/services PUT");
}

export async function regenerateBillingPdfAPI(
  billingDetailId: string
): Promise<{ status: string; message: string; pdf_path: string }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/regenerate-pdf`, {
    method: "POST",
  });
  return ok(response, "Fehler bei /billing/detail/regenerate-pdf");
}

export async function viewBillingPdfAPI(
  billingDetailId: string
): Promise<{ status: string; message: string; pdf_path: string }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/view-pdf`, {
    method: "POST",
  });
  return ok(response, "Fehler beim Öffnen der PDF");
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
