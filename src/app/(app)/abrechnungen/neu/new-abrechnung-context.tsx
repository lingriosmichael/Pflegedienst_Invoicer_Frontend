"use client";

import { createContext, useContext, useState, ReactNode } from "react";

interface NewAbrechnungContextValue {
  activeFile: string | null;
  setActiveFile: (file: string | null) => void;
  abrechnungsmonat: string;
  setAbrechnungsmonat: (month: string) => void;
}

const NewAbrechnungContext = createContext<NewAbrechnungContextValue | null>(null);

export function NewAbrechnungProvider({ children }: { children: ReactNode }) {
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [abrechnungsmonat, setAbrechnungsmonat] = useState("");

  return (
    <NewAbrechnungContext.Provider value={{ activeFile, setActiveFile, abrechnungsmonat, setAbrechnungsmonat }}>
      {children}
    </NewAbrechnungContext.Provider>
  );
}

export function useNewAbrechnung() {
  const ctx = useContext(NewAbrechnungContext);
  if (!ctx) throw new Error("useNewAbrechnung must be used within NewAbrechnungProvider");
  return ctx;
}
