
import { useEffect, useState } from "react";
import { pageWrapper, title } from "../styles";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";
import { NavFn } from "../types";
import { Box, CircularProgress, Alert } from "@mui/material";
import { apiFetch } from "../api";
import { API_BASE_URL } from "../config";

interface BillableInvoice {
  care_event_id: string;
  patient_name: string;
  period_start_date: string;
  period_end_date: string;
  billing_status: string;
  amount_owed: number;
  sum_total: number;
}

export default function AbrechnungenScreen({ onGo }: { onGo: NavFn }) {
  const [invoices, setInvoices] = useState<BillableInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadBillableInvoices();
  }, []);

  const loadBillableInvoices = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE_URL}/analytics/private-invoices`);
      if (!response.ok) throw new Error("Rechnungen konnten nicht geladen werden");
      const data = await response.json();
      setInvoices(data.invoices || []);
    } catch (err: any) {
      setError(err.message || "Fehler beim Laden der Rechnungen");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={pageWrapper}>
      <Card>
        <h1 style={title}>Neue Abrechnung</h1>

        <PrimaryButton onClick={() => onGo("new_abrechnung_upload")}>
          ➕ Neue Abrechnung
        </PrimaryButton>

      </Card>
    </div>
  );
}