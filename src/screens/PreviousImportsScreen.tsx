import { useState, useEffect } from "react";
import {
  Box,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
  Alert,
  Paper,
} from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import { API_BASE_URL } from "../config";

interface ImportedFile {
  filename: string;
  filepath: string;
  file_hash: string;
  size: number;
  modified: number;
}

interface PreviousImportsScreenProps {
  onGo?: (screen: any) => void;
}

export default function PreviousImportsScreen({ onGo: _ }: PreviousImportsScreenProps) {
  const [files, setFiles] = useState<ImportedFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFile, setSelectedFile] = useState<ImportedFile | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [abrechnungsmonat, setAbrechnungsmonat] = useState("");
  const [importMode, setImportMode] = useState("sgbxi");
  const [reimporting, setReimporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    loadFiles();
  }, []);

  const loadFiles = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE_URL}/previous_imports`);
      const data = await response.json();
      setFiles(data.files);
      setError("");
    } catch (err) {
      setError("Vorherige Importe konnten nicht geladen werden");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDialog = (file: ImportedFile) => {
    setSelectedFile(file);
    setOpenDialog(true);
    setMessage("");
    setError("");
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setSelectedFile(null);
    setAbrechnungsmonat("");
    setImportMode("sgbxi");
  };

  const handleReimport = async () => {
    if (!selectedFile || !abrechnungsmonat) {
      setError("Bitte füllen Sie alle Felder aus");
      return;
    }

    try {
      setReimporting(true);
      setError("");
      setMessage("");

      const formData = new FormData();
      formData.append("filename", selectedFile.filename);
      formData.append("abrechnungsmonat", abrechnungsmonat);
      formData.append("import_mode", importMode);

      const response = await fetch(`${API_BASE_URL}/reimport_pdf`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`Error: ${response.statusText}`);
      }

      const result = await response.json();
      setMessage(
        `✓ ${selectedFile.filename} erfolgreich erneut importiert - ${result.inserted} Rechnungen verarbeitet`
      );
      setTimeout(() => {
        handleCloseDialog();
      }, 2000);
    } catch (err: any) {
      setError(`Fehler beim Neuimport: ${err.message}`);
    } finally {
      setReimporting(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp * 1000).toLocaleString();
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
            <h2 style={{ margin: 0 }}>Zuvor importierte Dateien</h2>
            <Button
              startIcon={<RefreshIcon />}
              onClick={loadFiles}
              variant="outlined"
            >
              Aktualisieren
            </Button>
          </Box>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}

          {files.length === 0 ? (
            <Alert severity="info">
              Keine zuvor importierten Dateien gefunden. Verwenden Sie "Neue Abrechnung", um neue PDFs hochzuladen.
            </Alert>
          ) : (
            <TableContainer component={Paper}>
              <Table>
                <TableHead sx={{ backgroundColor: "#f5f5f5" }}>
                  <TableRow>
                    <TableCell><strong>Dateiname</strong></TableCell>
                    <TableCell><strong>Größe</strong></TableCell>
                    <TableCell><strong>Zuletzt geändert</strong></TableCell>
                    <TableCell align="right"><strong>Aktionen</strong></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {files.map((file) => (
                    <TableRow key={file.file_hash} hover>
                      <TableCell>{file.filename}</TableCell>
                      <TableCell>{formatFileSize(file.size)}</TableCell>
                      <TableCell>{formatDate(file.modified)}</TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          startIcon={<CloudUploadIcon />}
                          onClick={() => handleOpenDialog(file)}
                          variant="contained"
                          color="primary"
                        >
                          Erneut importieren
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      {/* Re-import Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="sm" fullWidth>
        <DialogTitle>PDF erneut importieren: {selectedFile?.filename}</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}

          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField
              label="Abrechnungsmonat"
              value={abrechnungsmonat}
              onChange={(e) => setAbrechnungsmonat(e.target.value)}
              placeholder="MMYYYY (z.B. 102025)"
              fullWidth
              disabled={reimporting}
            />

            <FormControl fullWidth disabled={reimporting}>
              <InputLabel>Importmodus</InputLabel>
              <Select
                value={importMode}
                label="Importmodus"
                onChange={(e) => setImportMode(e.target.value)}
              >
                <MenuItem value="sgbxi">SGBXI (Pflege)</MenuItem>
                <MenuItem value="sgbv">SGBV (Pflegekasse)</MenuItem>
                <MenuItem value="verhinderungspflege">Verhinderungspflege</MenuItem>
                <MenuItem value="entleistung">Entleistung</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog} disabled={reimporting}>
            Abbrechen
          </Button>
          <Button
            onClick={handleReimport}
            variant="contained"
            color="primary"
            disabled={!abrechnungsmonat || reimporting}
          >
            {reimporting ? <CircularProgress size={24} sx={{ mr: 1 }} /> : ""}
            Erneut importieren
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
