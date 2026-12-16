import type { Metadata } from "next";

export const metadata: Metadata = { title: "Rechnungen ausstellen" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
