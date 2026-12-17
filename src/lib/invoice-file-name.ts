// File name for a downloaded invoice PDF (V8): the server's Content-Disposition
// name ("Rechnung_<Nr>_<Nachname-Vorname>_<JJJJ-MM>.pdf"), else one built from the invoice number. Pure;
// covered by invoice-file-name.test.ts (`npm test`).

const SAFE_NAME = /^[A-Za-z0-9._-]+\.pdf$/

/** Reads `filename="…"` (or RFC 5987 `filename*=UTF-8''…`) from a Content-Disposition header. */
export function fileNameFromContentDisposition(header: string | null | undefined): string | null {
  if (!header) return null
  const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header)
  if (extended) {
    try {
      return decodeURIComponent(extended[1].trim().replace(/^"|"$/g, ""))
    } catch {
      // Malformed escape: fall through to the plain parameter.
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/.exec(header)
  if (!plain) return null
  return (plain[2] ?? plain[1]).trim() || null
}

/** `prefix`: "Stornorechnung" for a Stornorechnung's PDF (`Stornorechnung_<Nr>_….pdf` from the server). */
export function invoiceFileName(
  header: string | null | undefined,
  invoiceNumber?: number | null,
  prefix: "Rechnung" | "Stornorechnung" = "Rechnung"
): string {
  const fromServer = fileNameFromContentDisposition(header)
  // Only plain names: never a path or anything the browser would have to clean up.
  if (fromServer && SAFE_NAME.test(fromServer)) return fromServer
  return invoiceNumber ? `${prefix}_${invoiceNumber}.pdf` : `${prefix}.pdf`
}
