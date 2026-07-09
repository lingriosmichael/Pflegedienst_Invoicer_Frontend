import { useState } from "react";
import {
  Box,
  TextField,
  Button,
  Card,
  Typography,
  Stack,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import BuildIcon from "@mui/icons-material/Build";
import { apiFetch } from "../api";
import { API_BASE_URL } from "../config";

export default function AdminScreen() {
  const [abrechnungsmonat, setAbrechnungsmonat] = useState("");
  const [invoiceNum, setInvoiceNum] = useState("");
  const [loading, setLoading] = useState(false);

  const handleCompleteData = async () => {
    if (!abrechnungsmonat) return alert("Bitte Abrechnungsmonat eingeben");
    setLoading(true);
    try {
      const res = await apiFetch(`${API_BASE_URL}/complete_data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ abrechnungsmonat }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.message || "Server error");
      alert("✅ Daten ergänzt");
    } catch (e: any) {
      alert("Fehler: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerate = async () => {
    if (!invoiceNum) return alert("Bitte Rechnungsnummer eingeben");
    setLoading(true);
    try {
      const res = await apiFetch(`${API_BASE_URL}/regenerate_invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice_num: invoiceNum }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.message || "Server error");
      alert("✅ Rechnung neu erstellt");
    } catch (e: any) {
      alert("Fehler: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ bgcolor: "#00897b", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", p: 2 }}>
      <Card
        sx={{
          width: "100%",
          maxWidth: 600,
          bgcolor: "white",
          borderRadius: 2,
          p: 4,
        }}
      >
        <Typography variant="h5" sx={{ textAlign: "center", mb: 4, color: "#00695c" }}>
          Admin / Utilities
        </Typography>

        <Stack spacing={3}>
          {/* Daten ergänzen Section */}
          <Box>
            <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: "bold" }}>
              Daten ergänzen
            </Typography>
            <TextField
              fullWidth
              label="Abrechnungsmonat (MMYYYY)"
              value={abrechnungsmonat}
              onChange={(e) => setAbrechnungsmonat(e.target.value.replace(/\s+/g, ""))}
              placeholder="z.B. 092025"
              size="small"
              sx={{ mb: 2 }}
            />
            <Button
              fullWidth
              variant="contained"
              startIcon={<SaveIcon />}
              onClick={handleCompleteData}
              disabled={loading || !abrechnungsmonat}
              sx={{ bgcolor: "#00897b", "&:hover": { bgcolor: "#00695c" } }}
            >
              Daten ergänzen
            </Button>
          </Box>

            {/* Rechnung neu erzeugen Section */}
          <Box>
            <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: "bold" }}>
              Rechnung neu erzeugen
            </Typography>
            <TextField
              fullWidth
              label="Rechnungsnummer"
              value={invoiceNum}
              onChange={(e) => setInvoiceNum(e.target.value)}
              placeholder="z.B. 2025-00001"
              size="small"
              sx={{ mb: 2 }}
            />
            <Button
              fullWidth
              variant="contained"
              startIcon={<BuildIcon />}
              onClick={handleRegenerate}
              disabled={loading || !invoiceNum}
              sx={{ bgcolor: "#00897b", "&:hover": { bgcolor: "#00695c" } }}
            >
              Rechnung neu erzeugen
            </Button>
          </Box>
        </Stack>
      </Card>
    </Box>
  );
}
