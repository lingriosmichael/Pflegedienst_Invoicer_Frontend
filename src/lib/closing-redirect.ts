import { redirect } from "next/navigation";

import { closingHref } from "./billing-month";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The old import pages (`/abrechnungen`, `/abrechnungen/neu/upload`,
 * `/abrechnungen/neu/process`) moved to "Monat abschließen", step 1. The
 * month is kept (`?monat=`, or `?month=` from older links); everything else,
 * such as the stored file name, is dropped.
 */
export async function redirectToImportStep(searchParams: SearchParams): Promise<never> {
  const params = await searchParams;
  redirect(closingHref(first(params.monat) ?? first(params.month), "import"));
}
