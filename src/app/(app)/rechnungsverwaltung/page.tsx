import { redirect } from "next/navigation";

import { invoicesHref } from "@/lib/invoice-list";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Rechnungsverwaltung moved to "Rechnungen" (spec Feature 2). The month is
 * kept (`?monat=`, or `?month=` from older links); the per-patient view
 * becomes the patient filter, across all months unless a month is given.
 */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  redirect(invoicesHref({ month: first(params.monat) ?? first(params.month), patientId: first(params.patient) }));
}
