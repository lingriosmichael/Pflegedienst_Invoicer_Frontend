import { redirectToImportStep } from "@/lib/closing-redirect";

// Moved to "Monat abschließen", step 1 (spec Feature 1, I1/I7/I9).
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return redirectToImportStep(searchParams);
}
