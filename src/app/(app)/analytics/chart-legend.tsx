import type { LegendPayload } from "recharts";

/**
 * Legend of the Auswertungen charts (review A2): names in ink, the series colour
 * only on the swatch, left-aligned above the plot, in the order of the bars. Pass it as
 * `<Legend content={ChartLegend} verticalAlign="top" align="left" itemSorter={null} />`;
 * recharts measures its height, so it never overlaps the axis.
 */
export function ChartLegend({ payload }: { payload?: readonly LegendPayload[] }) {
  if (!payload?.length) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 pb-4 text-caption text-text-primary">
      {payload.map((entry) => (
        <li key={String(entry.dataKey ?? entry.value)} className="flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: entry.color }} aria-hidden="true" />
          {entry.value}
        </li>
      ))}
    </ul>
  );
}
