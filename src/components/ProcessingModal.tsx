import {
  Dialog,
  DialogTitle,
  DialogContent,
  Box,
  CircularProgress,
  Typography,
  LinearProgress,
} from "@mui/material";

interface ProcessingModalProps {
  open: boolean;
  title: string;
  message: string;
  progress?: number; // 0-100, optional
  isIndeterminate?: boolean; // If true, shows spinning circle instead of progress bar
}

export default function ProcessingModal({
  open,
  title,
  message,
  progress,
  isIndeterminate = true,
}: ProcessingModalProps) {
  return (
    <Dialog
      open={open}
      onClose={() => {}}
      disableEscapeKeyDown
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 2,
          boxShadow: 6,
        },
      }}
    >
      <DialogTitle
        sx={{
          textAlign: "center",
          color: "#00695c",
          fontWeight: 600,
          fontSize: "1.2rem",
        }}
      >
        {title}
      </DialogTitle>

      <DialogContent
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 3,
          py: 4,
          minHeight: 200,
        }}
      >
        {/* Spinner or Progress Bar */}
        {isIndeterminate ? (
          <CircularProgress
            size={60}
            sx={{
              color: "#00897b",
            }}
          />
        ) : (
          <Box sx={{ width: "100%", mb: 2 }}>
            <LinearProgress
              variant="determinate"
              value={progress || 0}
              sx={{
                height: 8,
                borderRadius: 4,
                backgroundColor: "#e0f2f1",
                "& .MuiLinearProgress-bar": {
                  backgroundColor: "#00897b",
                  borderRadius: 4,
                },
              }}
            />
            <Typography
              variant="body2"
              sx={{
                textAlign: "center",
                mt: 1,
                color: "#666",
              }}
            >
              {progress}%
            </Typography>
          </Box>
        )}

        {/* Message */}
        <Typography
          variant="body1"
          sx={{
            textAlign: "center",
            color: "#333",
            fontSize: "1rem",
          }}
        >
          {message}
        </Typography>

        {/* Subtext */}
        <Typography
          variant="caption"
          sx={{
            textAlign: "center",
            color: "#999",
            fontSize: "0.85rem",
          }}
        >
          Bitte warten Sie, bis der Prozess abgeschlossen ist...
        </Typography>
      </DialogContent>
    </Dialog>
  );
}
