import { useDropzone } from "react-dropzone";
import { Paper, Typography, CircularProgress } from "@mui/material";

interface MuiPdfUploaderProps {
  onFilesAccepted: (files: File[]) => void;
  isLoading?: boolean;
}

export default function MuiPdfUploader({ onFilesAccepted, isLoading }: MuiPdfUploaderProps) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: onFilesAccepted,
    accept: { "application/pdf": [".pdf"] },
  });

  return (
    <Paper
      {...getRootProps()}
      sx={{
        p: 4,
        textAlign: "center",
        border: "2px dashed",
        borderColor: isDragActive ? "primary.main" : "divider",
        backgroundColor: isDragActive ? "action.hover" : "background.paper",
        cursor: "pointer",
        transition: "all 0.3s ease",
        "&:hover": {
          borderColor: "primary.main",
          backgroundColor: "action.hover",
        },
      }}
    >
      <input {...getInputProps()} />
      {isLoading ? (
        <CircularProgress />
      ) : (
        <>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📄</div>
          <Typography variant="h6" gutterBottom>
            {isDragActive ? "Datei hier ablegen" : "PDF hier ablegen oder klicken"}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Unterstützte Formate: PDF
          </Typography>
        </>
      )}
    </Paper>
  );
}
