import { redirectToClosingStep } from "@/lib/closing-redirect";

// Moved to "Monat abschließen", steps 3 and 4 (spec Feature 1, I9). The month is kept.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return redirectToClosingStep(searchParams, "ausstellen");
}
