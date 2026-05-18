import React from "react";
import { backBtnStyle } from "../styles";

export const BackButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement>
> = ({ children = "← Zurück", style, ...props }) => (
  <button style={{ ...backBtnStyle, ...style }} {...props}>
    {children}
  </button>
);