import React from "react";
import { card } from "../styles";

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  style,
  ...props
}) => (
  <div style={{ ...card, ...style }} {...props}>
    {children}
  </div>
);