// Chart colours come from the CSS tokens in globals.css (brand-to-code §1.5):
// a teal family ordered by importance, amber only as the last resort.
export const CHART_COLORS = {
  sgbxi: "var(--chart-1)", // SGB XI — Forest Teal
  sgbv: "var(--chart-2)", // SGB V — Sage
  entlastung: "var(--chart-3)", // Entlastungsleistung — Stone
  verhinderungspflege: "var(--chart-4)", // Verhinderungspflege — teal line
  beratungsbesuche: "var(--chart-5)", // Beratungsbesuche — amber
  /** Single-series charts. */
  single: "var(--chart-1)",
} as const;

export const CHART_TEXT = "var(--text-secondary)";
export const CHART_GRID_STROKE = "var(--border-default)";
export const CHART_AXIS_TICK = { fill: CHART_TEXT, fontSize: 12 };
export const CHART_CURSOR_FILL = "var(--surface-hover)";
