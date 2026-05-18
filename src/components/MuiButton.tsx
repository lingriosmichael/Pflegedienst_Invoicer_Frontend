import React from "react";
import { Button as MuiButton, ButtonProps } from "@mui/material";

interface CustomButtonProps extends ButtonProps {
  children: React.ReactNode;
}

export default function PrimaryButton({ children, ...props }: CustomButtonProps) {
  return (
    <MuiButton
      variant="contained"
      color="primary"
      sx={{ mt: 2, mb: 2 }}
      {...props}
    >
      {children}
    </MuiButton>
  );
}
