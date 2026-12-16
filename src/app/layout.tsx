import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

// Inter, as in Michael's mockup (16 Dec 2026). Variable font: every weight.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Pflegedienst Jung",
    template: "%s · Pflegedienst Jung",
  },
  description: "Abrechnungs- und Patientenverwaltung",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="de"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-app-radial">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
