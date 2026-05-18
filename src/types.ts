export type Screen =
  | "menu"
  | "ai_analytics"
  | "ai_result"
  | "abrechnungen"
  | "new_abrechnung_upload"
  | "new_abrechnung_process"
  | "previous_imports"
  | "admin"
  | "patients"
  | "patient_detail"
  | "rechnungsverwaltung";
export type NavFn = (s: Screen, result?: any) => void;
