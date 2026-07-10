import { ReactNode } from "react";
import { NewAbrechnungProvider } from "./new-abrechnung-context";

export default function NewAbrechnungLayout({ children }: { children: ReactNode }) {
  return <NewAbrechnungProvider>{children}</NewAbrechnungProvider>;
}
