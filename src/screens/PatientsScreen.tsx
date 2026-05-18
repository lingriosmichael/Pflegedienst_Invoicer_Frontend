import { useState, useEffect } from "react";
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Button,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  Alert,
  Typography,
  Checkbox,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import SaveIcon from "@mui/icons-material/Save";
import CancelIcon from "@mui/icons-material/Cancel";
import DeleteIcon from "@mui/icons-material/Delete";
import { listPatientsAPI, createPatientAPI, updatePatientAPI, deletePatientAPI } from "../api";

interface Patient {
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
}

export default function PatientsScreen() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editData, setEditData] = useState<Partial<Patient>>({});
  const [openDialog, setOpenDialog] = useState(false);
  const [newPatient, setNewPatient] = useState<Partial<Patient>>({
    name: "",
    birthdate: "",
    insurance_number: "",
    care_level: "",
    address: "",
    street_name: "",
    street_number: "",
    postal_code: "",
    city: "",
    debtor_number: "",
    include_service_packet: false,
  });

  useEffect(() => {
    loadPatients();
  }, []);

  const loadPatients = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listPatientsAPI();
      setPatients(data.patients || []);
    } catch (e: any) {
      console.error("Patient fetch error:", e);
      setError("Fehler beim Laden der Patienten: " + (e.message || String(e)));
    } finally {
      setLoading(false);
    }
  };

  const handleAddPatient = async () => {
    if (!newPatient.name || !newPatient.insurance_number) {
      alert("Bitte Name und Versicherungsnummer eingeben");
      return;
    }
    try {
      await createPatientAPI(newPatient as any);
      alert("✅ Patient erstellt");
      setNewPatient({
        name: "",
        birthdate: "",
        insurance_number: "",
        care_level: "",
        address: "",
        street_name: "",
        street_number: "",
        postal_code: "",
        city: "",
        debtor_number: "",
        include_service_packet: false,
      });
      setOpenDialog(false);
      await loadPatients();
    } catch (e: any) {
      alert("Fehler: " + e.message);
    }
  };

  const handleEditStart = (patient: Patient) => {
    setEditingId(patient.id);
    setEditData({ ...patient });
  };

  const handleEditCancel = () => {
    setEditingId(null);
    setEditData({});
  };

  const handleEditSave = async () => {
    if (!editingId) return;
    try {
      await updatePatientAPI(editingId, editData);
      alert("✅ Patient aktualisiert");
      await loadPatients();
      setEditingId(null);
      setEditData({});
    } catch (e: any) {
      alert("Fehler beim Speichern: " + e.message);
    }
  };

  const handleDeletePatient = async (patientId: number, patientName: string) => {
    if (!window.confirm(`Wollen Sie den Patienten "${patientName}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`)) {
      return;
    }
    try {
      await deletePatientAPI(patientId);
      alert("✅ Patient gelöscht");
      await loadPatients();
      setEditingId(null);
      setEditData({});
    } catch (e: any) {
      alert("Fehler beim Löschen: " + e.message);
    }
  };

  const handleFieldChange = (patientId: number, field: keyof Patient, value: string | boolean) => {
    if (patientId === editingId) {
      setEditData({ ...editData, [field]: value });
    }
  };

  return (
    <Box sx={{ p: 1, height: "100vh", display: "flex", flexDirection: "column" }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1, px: 2 }}>
        <Typography variant="h5" sx={{ color: "#00695c" }}>
          Patienten verwalten
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setOpenDialog(true)}
          sx={{ bgcolor: "#00897b", "&:hover": { bgcolor: "#00695c" } }}
        >
          Neuer Patient
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 1, mx: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", flex: 1 }}>
          <CircularProgress />
        </Box>
      ) : patients.length === 0 ? (
        <Alert severity="info">Keine Patienten vorhanden.</Alert>
      ) : (
        <TableContainer component={Paper} sx={{ flex: 1, display: "flex", flexDirection: "column", mx: 0, width: "100%", overflow: "auto" }}>
          <Table sx={{ tableLayout: "auto", width: "100%" }} size="small">
            <TableHead sx={{ position: "sticky", top: 0, zIndex: 10 }}>
              <TableRow sx={{ bgcolor: "#00897b" }}>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Name</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Geburtsdatum</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Versicherungs#</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Stufe</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Straße</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Hausnummer</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>PLZ</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Stadt</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Schuldner#</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", px: 1, py: 0.75 }}>Servicepaket</TableCell>
                <TableCell sx={{ color: "white", fontWeight: "bold", textAlign: "left", px: 1, py: 0.75 }}>Aktionen</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {patients.map((patient) => (
                <TableRow key={patient.id} sx={{ "&:nth-of-type(even)": { bgcolor: "#f5f5f5" } }}>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.name || ""}
                        onChange={(e) => handleFieldChange(patient.id, "name", e.target.value)}
                      />
                    ) : (
                      patient.name
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        type="date"
                        value={editData.birthdate || ""}
                        onChange={(e) => handleFieldChange(patient.id, "birthdate", e.target.value)}
                        InputLabelProps={{ shrink: true }}
                      />
                    ) : (
                      patient.birthdate
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.insurance_number || ""}
                        onChange={(e) => handleFieldChange(patient.id, "insurance_number", e.target.value)}
                      />
                    ) : (
                      patient.insurance_number
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.care_level || ""}
                        onChange={(e) => handleFieldChange(patient.id, "care_level", e.target.value)}
                      />
                    ) : (
                      patient.care_level
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.street_name || ""}
                        onChange={(e) => handleFieldChange(patient.id, "street_name", e.target.value)}
                      />
                    ) : (
                      patient.street_name || ""
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.street_number || ""}
                        onChange={(e) => handleFieldChange(patient.id, "street_number", e.target.value)}
                      />
                    ) : (
                      patient.street_number || ""
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.postal_code || ""}
                        onChange={(e) => handleFieldChange(patient.id, "postal_code", e.target.value)}
                      />
                    ) : (
                      patient.postal_code || ""
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.city || ""}
                        onChange={(e) => handleFieldChange(patient.id, "city", e.target.value)}
                      />
                    ) : (
                      patient.city || ""
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <TextField
                        size="small"
                        value={editData.debtor_number || ""}
                        onChange={(e) => handleFieldChange(patient.id, "debtor_number", e.target.value)}
                      />
                    ) : (
                      patient.debtor_number
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <Checkbox
                        size="small"
                        checked={editData.include_service_packet === true}
                        onChange={(e) => handleFieldChange(patient.id, "include_service_packet", e.target.checked)}
                      />
                    ) : (
                      patient.include_service_packet ? "Ja" : "Nein"
                    )}
                  </TableCell>
                  <TableCell padding="none" sx={{ px: 1, py: 0.5, textAlign: "left" }}>
                    {editingId === patient.id ? (
                      <Box sx={{ display: "flex", gap: 1, justifyContent: "center" }}>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<SaveIcon />}
                          onClick={handleEditSave}
                          sx={{ bgcolor: "#00897b" }}
                        >
                          Speichern
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<CancelIcon />}
                          onClick={handleEditCancel}
                        >
                          Abbrechen
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          color="error"
                          startIcon={<DeleteIcon />}
                          onClick={() => handleDeletePatient(patient.id, patient.name)}
                        >
                          Löschen
                        </Button>
                      </Box>
                    ) : (
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<EditIcon />}
                        onClick={() => handleEditStart(patient)}
                        sx={{ bgcolor: "#00897b" }}
                      >
                        Bearbeiten
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Add Patient Dialog */}
      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Neuer Patient</DialogTitle>
        <DialogContent sx={{ pt: 2, display: "flex", flexDirection: "column", gap: 2 }}>
          <TextField
            fullWidth
            label="Name"
            value={newPatient.name || ""}
            onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
          />
          <TextField
            fullWidth
            label="Geburtsdatum"
            type="date"
            value={newPatient.birthdate || ""}
            onChange={(e) => setNewPatient({ ...newPatient, birthdate: e.target.value })}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            fullWidth
            label="Versicherungsnummer"
            value={newPatient.insurance_number || ""}
            onChange={(e) => setNewPatient({ ...newPatient, insurance_number: e.target.value })}
          />
          <TextField
            fullWidth
            label="Pflegestufe"
            value={newPatient.care_level || ""}
            onChange={(e) => setNewPatient({ ...newPatient, care_level: e.target.value })}
          />
          <TextField
            fullWidth
            label="Straße"
            value={newPatient.street_name || ""}
            onChange={(e) => setNewPatient({ ...newPatient, street_name: e.target.value })}
          />
          <TextField
            fullWidth
            label="Hausnummer"
            value={newPatient.street_number || ""}
            onChange={(e) => setNewPatient({ ...newPatient, street_number: e.target.value })}
          />
          <TextField
            fullWidth
            label="Postleitzahl"
            value={newPatient.postal_code || ""}
            onChange={(e) => setNewPatient({ ...newPatient, postal_code: e.target.value })}
          />
          <TextField
            fullWidth
            label="Stadt"
            value={newPatient.city || ""}
            onChange={(e) => setNewPatient({ ...newPatient, city: e.target.value })}
          />
          <TextField
            fullWidth
            label="Schuldnernummer"
            value={newPatient.debtor_number || ""}
            onChange={(e) => setNewPatient({ ...newPatient, debtor_number: e.target.value })}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDialog(false)}>Abbrechen</Button>
          <Button
            variant="contained"
            onClick={handleAddPatient}
            sx={{ bgcolor: "#00897b" }}
          >
            Speichern
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
