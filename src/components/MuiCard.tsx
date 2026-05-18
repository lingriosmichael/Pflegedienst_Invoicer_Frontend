import React from "react";
import { Paper, Box } from "@mui/material";

interface MuiCardProps {
  title?: string;
  children: React.ReactNode;
  sx?: any;
}

export default function MuiCard({ title, children, sx }: MuiCardProps) {
  return (
    <Paper
      elevation={3}
      sx={{
        p: 3,
        mb: 2,
        borderRadius: "8px",
        ...sx,
      }}
    >
      {title && (
        <Box
          component="h2"
          sx={{
            fontSize: "1.5rem",
            fontWeight: "bold",
            mb: 2,
            color: "primary.main",
          }}
        >
          {title}
        </Box>
      )}
      {children}
    </Paper>
  );
}
