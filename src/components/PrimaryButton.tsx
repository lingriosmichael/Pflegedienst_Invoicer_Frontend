import React from "react";
import { primaryButtonStyle } from "../styles";

export const PrimaryButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement>
> = ({ children, style, ...props }) => (
  <button style={{ ...primaryButtonStyle, ...style }} {...props}>
    {children}
  </button>
);