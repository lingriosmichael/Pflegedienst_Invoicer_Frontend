import { API_BASE_URL } from "./config";
import { getToken, logout } from "./auth";

/**
 * fetch() wrapper that attaches the session token to every backend request.
 * Use this instead of calling fetch() directly so auth stays centralized.
 * On a 401 (missing/expired session), clears the token and forces re-login.
 */
export async function apiFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    logout();
  }
  return response;
}

/**
 * Upload a PDF file (multipart)
 */
export async function uploadPdfAPI(file: File) {
  const form = new FormData();
  form.append("file", file, file.name);

  const response = await apiFetch(`${API_BASE_URL}/upload_pdf`, {
    method: "POST",
    body: form,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /upload_pdf: ${text}`);
  }

  return response.json() as Promise<{ status: string; filename: string }>;
}

/**
 * Prepare PDF: extract and chunk (calls /prepare_pdf)
 */
export async function preparePdfAPI(params: {
  file_name: string;
  abrechnungsmonat: string;
  mode?: string;
}) {
  const response = await apiFetch(`${API_BASE_URL}/prepare_pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Fehler bei /prepare_pdf: ${errorText}`);
  }

  return response.json() as Promise<{ status: string; file_name: string; imported_chunks: number }>;
}

/**
 * Process a PDF file (calls /process_pdf)
 * - mode can be "sgbxi" or "entlastungsleistung"
 */
export async function processFileAPI(params: {
  file_name: string;
  abrechnungsmonat: string;
  mode: "sgbxi" | "entlastungsleistung";
}) {
  const response = await apiFetch(`${API_BASE_URL}/process_pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Fehler bei /process_pdf: ${errorText}`);
  }

  return response.json() as Promise<{ status: string; mode: string; imported_chunks: number }>;
}

/**
 * Generate invoices (calls /generate_invoices)
 */
export async function generateInvoicesAPI(abrechnungsmonat: string) {
  const response = await apiFetch(`${API_BASE_URL}/generate_invoices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Fehler bei /generate_invoices: ${errorText}`);
  }

  return response.json() as Promise<{
    status: string;
    message: string;
    abrechnungsmonat: string;
    generated: number;
    total_cases: number;
    failed: number;
  }>;
}

/**
 * Regenerate existing invoices for a month without re-running mark_ready
 */
export async function regenerateInvoicesAPI(abrechnungsmonat: string) {
  const response = await apiFetch(`${API_BASE_URL}/regenerate_invoices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Fehler bei /regenerate_invoices: ${errorText}`);
  }

  return response.json() as Promise<{
    status: string;
    message: string;
    abrechnungsmonat: string;
    generated: number;
    total_cases: number;
    failed: number;
  }>;
}

/**
 * Complete data (auto-fix patient/service data)
 */
export async function completeDataAPI(abrechnungsmonat: string) {
  const response = await apiFetch(`${API_BASE_URL}/complete_data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ abrechnungsmonat }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /complete_data: ${text}`);
  }

  return response.json();
}

/**
 * Check service fields (dry-run)
 */
export async function checkServiceFieldsAPI() {
  const response = await apiFetch(`${API_BASE_URL}/check_service_fields`, { method: "POST" });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /check_service_fields: ${text}`);
  }
  return response.json();
}

/**
 * Retry failed imports
 */
export async function retryFailedAPI() {
  const response = await apiFetch(`${API_BASE_URL}/retry_failed`, { method: "POST" });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /retry_failed: ${text}`);
  }
  return response.json();
}

/**
 * Regenerate a specific invoice
 */
export async function regenerateInvoiceAPI(invoice_num: string) {
  const response = await apiFetch(`${API_BASE_URL}/regenerate_invoice`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoice_num }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /regenerate_invoice: ${text}`);
  }
  return response.json();
}

/**
 * Mark month ready
 */
export async function markReadyAPI(invoicing_month: string, only_positive = false) {
  const response = await apiFetch(`${API_BASE_URL}/mark_ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoicing_month, only_positive }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /mark_ready: ${text}`);
  }
  return response.json();
}

/**
 * Mark month ready (legacy Entleistung logic: >125 EUR per month)
 * Use this for months before the yearly cumulative logic (e.g., December 2025)
 */
export async function markReadyLegacyAPI(invoicing_month: string, only_positive = false) {
  const response = await apiFetch(`${API_BASE_URL}/mark_ready_legacy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoicing_month, only_positive }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /mark_ready_legacy: ${text}`);
  }
  return response.json();
}

/**
 * AI visualize (natural language question)
 */
export async function aiVisualizeAPI(question: string, mode: string | "auto" = "auto") {
  const response = await apiFetch(`${API_BASE_URL}/ai/visualize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, mode }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /ai/visualize: ${text}`);
  }
  return response.json();
}

/**
 * Logs stream helper: returns a ReadableStream of server-sent events
 */
export function logsStreamUrl() {
  return `${API_BASE_URL}/logs/stream`;
}

/**
 * Patient CRUD endpoints
 */

/**
 * List all patients
 */
export async function listPatientsAPI() {
  const response = await apiFetch(`${API_BASE_URL}/patients`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /patients: ${text}`);
  }
  const json = await response.json();
  console.log("Patients response:", json);
  return json as Promise<{
    status: string;
    patients: Array<{
      id: number;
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
    }>;
  }>;
}

/**
 * Get a single patient by ID
 */
export async function getPatientAPI(patient_id: number) {
  const response = await apiFetch(`${API_BASE_URL}/patient/${patient_id}`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /patient/{id}: ${text}`);
  }
  return response.json() as Promise<{
    status: string;
    patient: {
      id: number;
      name: string;
      date_of_birth?: string;
      birthdate?: string;
      insurance_number: string;
      care_level: string;
      street_name?: string;
      street_number?: string;
      postal_code?: string;
      city?: string;
      address?: string;
      debtor_id?: string;
      debtor_number?: string;
      include_service_packet: boolean;
    };
  }>;
}

/**
 * Create a new patient
 */
export async function createPatientAPI(patient: {
  name: string;
  date_of_birth?: string;
  birthdate?: string;
  insurance_number: string;
  care_level: string;
  street_name?: string;
  street_number?: string;
  postal_code?: string;
  city?: string;
  address?: string;
  debtor_id?: string;
  debtor_number?: string;
  include_service_packet?: boolean;
}) {
  const response = await apiFetch(`${API_BASE_URL}/patient`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /patient POST: ${text}`);
  }
  return response.json() as Promise<{ status: string; patient_id: number }>;
}

/**
 * Update an existing patient
 */
export async function updatePatientAPI(patient_id: number, patient: Partial<{
  name: string;
  date_of_birth?: string;
  birthdate?: string;
  insurance_number: string;
  care_level: string;
  street_name?: string;
  street_number?: string;
  postal_code?: string;
  city?: string;
  address?: string;
  debtor_id?: string;
  debtor_number?: string;
  include_service_packet: boolean;
}>) {
  const response = await apiFetch(`${API_BASE_URL}/patient/${patient_id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patient),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /patient/{id} PUT: ${text}`);
  }
  return response.json() as Promise<{ status: string }>;
}

/**
 * Delete a patient
 */
export async function deletePatientAPI(patient_id: number) {
  const response = await apiFetch(`${API_BASE_URL}/patient/${patient_id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /patient DELETE: ${text}`);
  }
  return response.json() as Promise<{ status: string; deleted: boolean }>;
}

// ==============================
// Billing Management APIs (Rechnungsverwaltung)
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

export interface BillingDetailWithPatient extends BillingDetail {
  patient_name: string;
  patient_id: string;
}

export interface BillingMonth {
  invoicing_month: string;
  count: number;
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
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/patients: ${text}`);
  }
  return response.json();
}

export async function getPatientPendingBillingAPI(patientId: string): Promise<{ status: string; billing_details: BillingDetail[] }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/patient/${patientId}/pending`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/patient/${patientId}/pending: ${text}`);
  }
  return response.json();
}

export async function getBillingMonthsAPI(): Promise<{ status: string; months: BillingMonth[] }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/months`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/months: ${text}`);
  }
  return response.json();
}

export async function getBillingByMonthAPI(invoicingMonth: string): Promise<{ status: string; billing_details: BillingDetailWithPatient[] }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/by-month/${encodeURIComponent(invoicingMonth)}`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/by-month/${invoicingMonth}: ${text}`);
  }
  return response.json();
}

export async function getBillingDetailServicesAPI(billingDetailId: string): Promise<{ status: string; billing_detail_id: string; care_event_id: string; services: ServiceItem[]; sum_covered: number; sum_total: number }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/services`);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/detail/${billingDetailId}/services: ${text}`);
  }
  return response.json();
}

export async function updateBillingDetailServicesAPI(billingDetailId: string, services: ServiceItem[], sumCovered?: number): Promise<{ status: string; message: string; sum_total: number; sum_covered: number; services_count: number }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/services`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ services, sum_covered: sumCovered }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/detail/${billingDetailId}/services PUT: ${text}`);
  }
  return response.json();
}

export async function regenerateBillingPdfAPI(billingDetailId: string): Promise<{ status: string; message: string; pdf_path: string }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/regenerate-pdf`, {
    method: "POST",
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei /billing/detail/${billingDetailId}/regenerate-pdf: ${text}`);
  }
  return response.json();
}

export async function viewBillingPdfAPI(billingDetailId: string): Promise<{ status: string; message: string; pdf_path: string }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/view-pdf`, {
    method: "POST",
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler beim Öffnen: ${text}`);
  }
  return response.json();
}

export async function updateBillingStatusAPI(billingDetailId: string, billingStatus: string): Promise<{ status: string; billing_status: string }> {
  const response = await apiFetch(`${API_BASE_URL}/billing/detail/${billingDetailId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ billing_status: billingStatus }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Fehler bei Status-Update: ${text}`);
  }
  return response.json();
}

// ==============================
// Analytics & Dashboard APIs
// ==============================

export interface DashboardWidget {
  id: string;
  title: string;
  chart_type: string;
  chart_data: any;
  chart_config: any;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  created_at: string;
  updated_at: string;
}
