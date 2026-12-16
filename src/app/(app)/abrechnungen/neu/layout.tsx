import type { Metadata } from "next";
import { ReactNode } from "react";
import { NewAbrechnungProvider } from "./new-abrechnung-context";

export const metadata: Metadata = { title: "Neue Abrechnung" };

export default function NewAbrechnungLayout({ children }: { children: ReactNode }) {
  return <NewAbrechnungProvider>{children}</NewAbrechnungProvider>;
}
