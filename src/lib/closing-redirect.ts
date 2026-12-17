import { redirect } from "next/navigation";

import { closingHref, type ClosingStepAnchor } from "./billing-month";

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
  return redirectToClosingStep(searchParams, "import");
}

/**
 * Any old page that moved into "Monat abschließen", with the month kept. A
 * step that cannot be opened yet falls back to the first open step there.
 */
export async function redirectToClosingStep(searchParams: SearchParams, anchor: ClosingStepAnchor): Promise<never> {
  const params = await searchParams;
  redirect(closingHref(first(params.monat) ?? first(params.month), anchor));
}
