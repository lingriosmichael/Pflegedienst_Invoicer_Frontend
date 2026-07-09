import React, { useState, useEffect } from "react";
import {
  Box,
  Typography,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Collapse,
  Button,
  CircularProgress,
  Alert,
  Autocomplete,
  Chip,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import DeleteIcon from "@mui/icons-material/Delete";
import SaveIcon from "@mui/icons-material/Save";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import VisibilityIcon from "@mui/icons-material/Visibility";
import {
  getBillingPatientsAPI,
  getPatientPendingBillingAPI,
  getBillingDetailServicesAPI,
  updateBillingDetailServicesAPI,
  regenerateBillingPdfAPI,
  viewBillingPdfAPI,
  updateBillingStatusAPI,
  BillingPatient,
  BillingDetail,
  ServiceItem,
} from "../api";

interface ExpandedRowProps {
  billingDetail: BillingDetail;
  onSaveSuccess: () => void;
}

const ExpandedRow: React.FC<ExpandedRowProps> = ({
  billingDetail,
  onSaveSuccess,
}) => {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [sumCovered, setSumCovered] = useState<number>(
    billingDetail.sum_covered || 0
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [viewingPdf, setViewingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    loadServices();
  }, [billingDetail.billing_detail_id]);

  const loadServices = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getBillingDetailServicesAPI(billingDetail.billing_detail_id);
      setServices(data.services);
      setSumCovered(billingDetail.sum_covered || 0);
    } catch (err) {
      setError("Fehler beim Laden der Services");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleServiceChange = (
    index: number,
    field: keyof ServiceItem,
    value: string | number
  ) => {
    const updatedServices = [...services];
    if (field === "quantity_value") {
      const qty = parseFloat(value as string) || 0;
      updatedServices[index] = {
        ...updatedServices[index],
        quantity_value: qty,
        line_total: qty * (updatedServices[index].unit_price || 0),
      };
    } else if (field === "service_description") {
      updatedServices[index] = {
        ...updatedServices[index],
        service_description: value as string,
      };
    }
    setServices(updatedServices);
  };

  const handleDeleteService = (index: number) => {
    const updatedServices = services.filter((_, i) => i !== index);
    setServices(updatedServices);
  };

  const calculateNewTotal = () => {
    return services.reduce((sum, s) => sum + (s.line_total || 0), 0);
  };

  const persistCurrentEdits = async () => {
    return updateBillingDetailServicesAPI(
      billingDetail.billing_detail_id,
      services,
      sumCovered
    );
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      await persistCurrentEdits();
      setSuccess("Änderungen gespeichert");
      onSaveSuccess();
    } catch (err) {
      setError("Fehler beim Speichern");
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleGeneratePdf = async () => {
    try {
      setGeneratingPdf(true);
      setError(null);
      setSuccess(null);
      await persistCurrentEdits();
      await regenerateBillingPdfAPI(billingDetail.billing_detail_id);
      setSuccess("PDF erfolgreich generiert");
      onSaveSuccess(); // Refresh to show new invoice number
    } catch (err) {
      setError("Fehler beim Generieren des PDFs");
      console.error(err);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleViewPdf = async () => {
    try {
      setViewingPdf(true);
      setError(null);
      await viewBillingPdfAPI(billingDetail.billing_detail_id);
    } catch (err: any) {
      setError(err.message || "Fehler beim Öffnen des PDFs");
      console.error(err);
    } finally {
      setViewingPdf(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 2, display: "flex", justifyContent: "center" }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 2, bgcolor: "grey.50" }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}

      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        Services ({services.length})
      </Typography>

      <TableContainer component={Paper} variant="outlined" sx={{ mb: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: "grey.100" }}>
              <TableCell>Beschreibung</TableCell>
              <TableCell align="right" sx={{ width: 100 }}>
                Menge
              </TableCell>
              <TableCell align="right" sx={{ width: 100 }}>
                Einzelpreis
              </TableCell>
              <TableCell align="right" sx={{ width: 100 }}>
                Gesamt
              </TableCell>
              <TableCell align="center" sx={{ width: 60 }}>
                Aktion
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {services.map((service, index) => (
              <TableRow key={index}>
                <TableCell>
                  <TextField
                    size="small"
                    fullWidth
                    value={service.service_description || ""}
                    onChange={(e) =>
                      handleServiceChange(index, "service_description", e.target.value)
                    }
                    variant="outlined"
                  />
                </TableCell>
                <TableCell align="right">
                  <TextField
                    size="small"
                    type="number"
                    value={service.quantity_value || 0}
                    onChange={(e) =>
                      handleServiceChange(index, "quantity_value", e.target.value)
                    }
                    variant="outlined"
                    sx={{ width: 80 }}
                    inputProps={{ min: 0, step: 0.5 }}
                  />
                </TableCell>
                <TableCell align="right">
                  €{(service.unit_price || 0).toFixed(2)}
                </TableCell>
                <TableCell align="right">
                  €{(service.line_total || 0).toFixed(2)}
                </TableCell>
                <TableCell align="center">
                  <Tooltip title="Löschen">
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => handleDeleteService(index)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
            {services.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} align="center">
                  Keine Services vorhanden
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Box sx={{ display: "flex", gap: 2, alignItems: "center", mb: 2 }}>
        <TextField
          label="Abgedeckter Betrag (€)"
          type="number"
          size="small"
          value={sumCovered}
          onChange={(e) => setSumCovered(parseFloat(e.target.value) || 0)}
          inputProps={{ min: 0, step: 0.01 }}
          sx={{ width: 200 }}
        />
        <Typography variant="body2">
          Leistungssumme: <strong>€{calculateNewTotal().toFixed(2)}</strong>
        </Typography>
      </Box>

      <Box sx={{ display: "flex", gap: 2 }}>
        <Button
          variant="contained"
          color="primary"
          startIcon={saving ? <CircularProgress size={16} /> : <SaveIcon />}
          onClick={handleSave}
          disabled={saving || generatingPdf}
        >
          Speichern
        </Button>
        <Button
          variant="outlined"
          color="secondary"
          startIcon={
            generatingPdf ? <CircularProgress size={16} /> : <PictureAsPdfIcon />
          }
          onClick={handleGeneratePdf}
          disabled={saving || generatingPdf || viewingPdf}
        >
          Generieren
        </Button>
        <Button
          variant="outlined"
          color="info"
          startIcon={
            viewingPdf ? <CircularProgress size={16} /> : <VisibilityIcon />
          }
          onClick={handleViewPdf}
          disabled={saving || generatingPdf || viewingPdf || !billingDetail.invoice_number}
        >
          Ansehen
        </Button>
      </Box>
    </Box>
  );
};

interface BillingRowProps {
  billingDetail: BillingDetail;
  onSaveSuccess: () => void;
}

const BillingRow: React.FC<BillingRowProps> = ({
  billingDetail,
  onSaveSuccess,
}) => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(billingDetail.billing_status);
  const [updating, setUpdating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);

  // Status progression: "" -> invoice_needed -> sent -> paid (one-way only)
  const statusProgression = ["", "invoice_needed", "sent", "paid"];
  const statusColors: Record<string, "warning" | "info" | "success" | "default"> = {
    "": "default",
    invoice_needed: "warning",
    sent: "info",
    paid: "success",
  };
  const statusLabels: Record<string, string> = {
    "": "-",
    invoice_needed: "Offen",
    sent: "Versendet",
    paid: "Bezahlt",
  };

  // Get next status in progression (or null if at end)
  const getNextStatus = (): string | null => {
    const currentIndex = statusProgression.indexOf(status);
    if (currentIndex === -1) return "invoice_needed"; // Unknown status, start at invoice_needed
    if (currentIndex >= statusProgression.length - 1) return null; // Already at "paid"
    return statusProgression[currentIndex + 1];
  };

  const handleStatusClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = getNextStatus();
    if (nextStatus) {
      setPendingStatus(nextStatus);
      setConfirmOpen(true);
    }
  };

  const handleConfirmStatus = async () => {
    if (!pendingStatus) return;
    setConfirmOpen(false);
    setUpdating(true);
    try {
      await updateBillingStatusAPI(billingDetail.billing_detail_id, pendingStatus);
      setStatus(pendingStatus);
      onSaveSuccess(); // Refresh to get updated dates
    } catch (err) {
      console.error("Failed to update status:", err);
    } finally {
      setUpdating(false);
      setPendingStatus(null);
    }
  };

  const handleCancelConfirm = () => {
    setConfirmOpen(false);
    setPendingStatus(null);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "-";
    // Keep German short format DD.MM.YY as-is
    if (dateStr.match(/^\d{1,2}\.\d{1,2}\.\d{2}$/)) {
      return dateStr;
    }
    // Handle ISO or other formats
    try {
      const date = new Date(dateStr);
      if (!isNaN(date.getTime())) {
        return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
      }
    } catch {
      // fall through
    }
    return dateStr;
  };

  const formatPeriod = (startDate: string | null, endDate: string | null) => {
    const start = formatDate(startDate);
    const end = formatDate(endDate);
    if (start === "-" && end === "-") return "-";
    return `${start} - ${end}`;
  };

  // Calculate days outstanding since invoice was sent
  const calculateDaysOutstanding = (): number | null => {
    if (status !== "sent" || !billingDetail.date_invoice_sent) return null;
    try {
      const sentDate = new Date(billingDetail.date_invoice_sent);
      const now = new Date();
      const diffTime = now.getTime() - sentDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      return diffDays;
    } catch {
      return null;
    }
  };

  const daysOutstanding = calculateDaysOutstanding();

  return (
    <>
      <TableRow
        sx={{
          "& > *": { borderBottom: "unset" },
          cursor: "pointer",
          "&:hover": { bgcolor: "grey.50" },
        }}
        onClick={() => setOpen(!open)}
      >
        <TableCell>
          <IconButton size="small">
            {open ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
          </IconButton>
        </TableCell>
        <TableCell>
          {formatPeriod(billingDetail.period_start_date, billingDetail.period_end_date)}
        </TableCell>
        <TableCell>
          <Chip
            label={billingDetail.event_type}
            size="small"
            color="primary"
            variant="outlined"
          />
        </TableCell>
        <TableCell>
          {billingDetail.invoice_number || "-"}
        </TableCell>
        <TableCell align="right">
          €{(billingDetail.sum_total || 0).toFixed(2)}
        </TableCell>
        <TableCell align="right">
          €{(billingDetail.sum_covered || 0).toFixed(2)}
        </TableCell>
        <TableCell>
          <Tooltip title={status === "paid" ? "Status ist endgültig" : "Klicken um Status zu ändern"}>
            <span>
              <Chip
                label={updating ? "..." : statusLabels[status] || status}
                size="small"
                color={statusColors[status] || "warning"}
                onClick={status === "paid" ? undefined : handleStatusClick}
                disabled={status === "paid"}
                sx={{ cursor: status === "paid" ? "default" : "pointer" }}
              />
            </span>
          </Tooltip>
        </TableCell>
        <TableCell>
          {formatDate(billingDetail.date_invoice_created)}
        </TableCell>
        <TableCell>
          {formatDate(billingDetail.date_invoice_sent)}
        </TableCell>
        <TableCell>
          {daysOutstanding !== null ? (
            <Chip
              label={`${daysOutstanding} Tage`}
              size="small"
              color={daysOutstanding > 15 ? "error" : "default"}
              variant={daysOutstanding > 15 ? "filled" : "outlined"}
            />
          ) : (
            "-"
          )}
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell style={{ paddingBottom: 0, paddingTop: 0 }} colSpan={10}>
          <Collapse in={open} timeout="auto" unmountOnExit>
            <ExpandedRow
              billingDetail={billingDetail}
              onSaveSuccess={onSaveSuccess}
            />
          </Collapse>
        </TableCell>
      </TableRow>

      {/* Status Change Confirmation Dialog */}
      <Dialog open={confirmOpen} onClose={handleCancelConfirm}>
        <DialogTitle>Status ändern</DialogTitle>
        <DialogContent>
          <Typography>
            Möchten Sie den Status von{" "}
            <strong>{statusLabels[status] || status || "-"}</strong> auf{" "}
            <strong>{statusLabels[pendingStatus || ""] || pendingStatus}</strong>{" "}
            ändern?
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Diese Änderung kann nicht rückgängig gemacht werden.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancelConfirm}>Abbrechen</Button>
          <Button
            onClick={handleConfirmStatus}
            variant="contained"
            color="primary"
          >
            Bestätigen
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

const RechnungsverwaltungScreen: React.FC = () => {
  const [patients, setPatients] = useState<BillingPatient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<BillingPatient | null>(
    null
  );
  const [billingDetails, setBillingDetails] = useState<BillingDetail[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  // Extract year from period_end_date (format: DD.MM.YY)
  const getYearFromDate = (dateStr: string | null): string | null => {
    if (!dateStr) return null;
    const parts = dateStr.split(".");
    if (parts.length === 3) {
      let year = parseInt(parts[2], 10);
      // Convert 2-digit year to 4-digit
      year = year < 50 ? 2000 + year : 1900 + year;
      return year.toString();
    }
    return null;
  };

  // Get unique years from billing details (from period_end_date)
  const availableYears = React.useMemo(() => {
    const years = new Set<string>();
    billingDetails.forEach((detail) => {
      const year = getYearFromDate(detail.period_end_date);
      if (year) years.add(year);
    });
    return Array.from(years).sort().reverse(); // Most recent first
  }, [billingDetails]);

  // Auto-select first year when data loads
  React.useEffect(() => {
    if (availableYears.length > 0 && !selectedYear) {
      setSelectedYear(availableYears[0]);
    }
  }, [availableYears, selectedYear]);

  // Filter billing details by selected year
  const filteredBillingDetails = React.useMemo(() => {
    if (!selectedYear) return billingDetails;
    return billingDetails.filter((detail) => {
      const year = getYearFromDate(detail.period_end_date);
      return year === selectedYear;
    });
  }, [billingDetails, selectedYear]);

  useEffect(() => {
    loadPatients();
  }, []);

  const loadPatients = async () => {
    try {
      setLoadingPatients(true);
      setError(null);
      const data = await getBillingPatientsAPI();
      setPatients(data.patients);
    } catch (err) {
      setError("Fehler beim Laden der Patienten");
      console.error(err);
    } finally {
      setLoadingPatients(false);
    }
  };

  const loadBillingDetails = async (patientId: string) => {
    try {
      setLoadingDetails(true);
      setError(null);
      const data = await getPatientPendingBillingAPI(patientId);
      setBillingDetails(data.billing_details);
    } catch (err) {
      setError("Fehler beim Laden der Rechnungsdetails");
      console.error(err);
    } finally {
      setLoadingDetails(false);
    }
  };

  const handlePatientSelect = (patient: BillingPatient | null) => {
    setSelectedPatient(patient);
    setSelectedYear(null); // Reset year when patient changes
    if (patient) {
      loadBillingDetails(patient.id);
    } else {
      setBillingDetails([]);
    }
  };

  const handleSaveSuccess = () => {
    if (selectedPatient) {
      loadBillingDetails(selectedPatient.id);
    }
  };

  return (
    <Box sx={{ p: 3, maxWidth: 1200, mx: "auto" }}>
      <Typography variant="h4" sx={{ mb: 3 }}>
        Rechnungsverwaltung
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Paper sx={{ p: 2, mb: 3 }}>
        <Typography variant="subtitle1" sx={{ mb: 1 }}>
          Patient auswählen
        </Typography>
        <Autocomplete
          options={patients}
          getOptionLabel={(option) => option.name}
          value={selectedPatient}
          onChange={(_, newValue) => handlePatientSelect(newValue)}
          loading={loadingPatients}
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder="Patient suchen..."
              variant="outlined"
              InputProps={{
                ...params.InputProps,
                endAdornment: (
                  <>
                    {loadingPatients ? (
                      <CircularProgress color="inherit" size={20} />
                    ) : null}
                    {params.InputProps.endAdornment}
                  </>
                ),
              }}
            />
          )}
          renderOption={(props, option) => (
            <li {...props}>
              <span>{option.name}</span>
            </li>
          )}
          noOptionsText="Keine Patienten mit ausstehenden Rechnungen"
        />
      </Paper>

      {selectedPatient && (
        <Paper sx={{ p: 2 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Rechnungen für {selectedPatient.name}
          </Typography>

          {/* Year Filter */}
          {availableYears.length > 0 && (
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
              {availableYears.map((year) => (
                <Chip
                  key={year}
                  label={year}
                  onClick={() => setSelectedYear(year)}
                  color={selectedYear === year ? "primary" : "default"}
                  variant={selectedYear === year ? "filled" : "outlined"}
                />
              ))}
            </Box>
          )}

          {loadingDetails ? (
            <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
              <CircularProgress />
            </Box>
          ) : filteredBillingDetails.length === 0 ? (
            <Typography color="textSecondary" sx={{ p: 2 }}>
              Keine Rechnungen gefunden
            </Typography>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow sx={{ bgcolor: "grey.100" }}>
                    <TableCell sx={{ width: 50 }} />
                    <TableCell>Pflegezeitraum</TableCell>
                    <TableCell>Typ</TableCell>
                    <TableCell>Rechnungsnummer</TableCell>
                    <TableCell align="right">Gesamtbetrag</TableCell>
                    <TableCell align="right">Abgedeckt</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Erstellt</TableCell>
                    <TableCell>Versendet</TableCell>
                    <TableCell>Tage Offen</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredBillingDetails.map((detail) => (
                    <BillingRow
                      key={detail.billing_detail_id}
                      billingDetail={detail}
                      onSaveSuccess={handleSaveSuccess}
                    />
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      )}

      {!selectedPatient && !loadingPatients && patients.length > 0 && (
        <Paper sx={{ p: 4, textAlign: "center" }}>
          <Typography color="textSecondary">
            Wählen Sie einen Patienten aus, um die ausstehenden Rechnungen zu
            sehen
          </Typography>
        </Paper>
      )}

      {!loadingPatients && patients.length === 0 && (
        <Paper sx={{ p: 4, textAlign: "center" }}>
          <Typography color="textSecondary">
            Keine Patienten mit ausstehenden Rechnungen gefunden
          </Typography>
        </Paper>
      )}
    </Box>
  );
};

export default RechnungsverwaltungScreen;
