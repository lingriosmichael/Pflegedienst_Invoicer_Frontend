// Reading the ZIP / Sammel-PDF response (step 7, review fe11 N7/N8): progress, safe file name, the
// count headers and the refusal body. No browser APIs and no app imports, so it runs under
// `node --test` with a stubbed Response; covered by invoice-files-download.test.ts (`npm test`).

import { fileNameFromContentDisposition } from "./invoice-file-name.ts"

export type FileKind = "zip" | "pdf"

export type InvoiceFilesProgress = { phase: "building" } | { phase: "loading"; percent: number | null }

export interface FileSkip {
  billing_detail_id: string
  invoice_number: number | null
  reason: string
  message: string
}

export interface ReadInvoiceFile {
  blob: Blob
  fileName: string
  /** From `X-Invoice-Files-Included` / `-Skipped`; null when the header is missing (a proxy may strip it). */
  included: number | null
  skipped: number | null
}

const SAFE_FILE_NAME: Record<FileKind, RegExp> = {
  zip: /^[A-Za-z0-9._-]+\.zip$/,
  pdf: /^[A-Za-z0-9._-]+\.pdf$/,
}
export const FALLBACK_FILE_NAME: Record<FileKind, string> = {
  zip: "Rechnungen.zip",
  pdf: "Sammeldruck_Rechnungen.pdf",
}

export function headerCount(response: Response, name: string): number | null {
  const value = response.headers.get(name)
  const n = value === null ? NaN : Number(value)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** Streams the body (progress when the size is known) and reads the file name and counts. */
export async function readInvoiceFilesResponse(
  kind: FileKind,
  response: Response,
  onProgress?: (progress: InvoiceFilesProgress) => void
): Promise<ReadInvoiceFile> {
  const size = headerCount(response, "Content-Length")
  const type = kind === "zip" ? "application/zip" : "application/pdf"
  let blob: Blob
  if (response.body) {
    let chunks: BlobPart[] = []
    const reader = response.body.getReader()
    let received = 0
    let lastPercent = -1
    onProgress?.({ phase: "loading", percent: size ? 0 : null })
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      received += value.byteLength
      const percent = size ? Math.min(100, Math.floor((received / size) * 100)) : null
      if (percent !== null && percent !== lastPercent) {
        lastPercent = percent
        onProgress?.({ phase: "loading", percent })
      }
    }
    blob = new Blob(chunks, { type })
    // Let the chunks go before the save, so the browser does not hold the file twice (N7).
    chunks = []
  } else {
    blob = new Blob([await response.blob()], { type })
  }
  const fromServer = fileNameFromContentDisposition(response.headers.get("Content-Disposition"))
  return {
    blob,
    fileName: fromServer && SAFE_FILE_NAME[kind].test(fromServer) ? fromServer : FALLBACK_FILE_NAME[kind],
    included: headerCount(response, "X-Invoice-Files-Included"),
    skipped: headerCount(response, "X-Invoice-Files-Skipped"),
  }
}

/**
 * A refused request's body: 413/422 carry a German string, 409 an object with `message` and `skipped`.
 * FastAPI's own validation body (a list), non-JSON and anything else keep the fallback.
 */
export async function readInvoiceFilesFailure(
  response: Response,
  fallback: string
): Promise<{ message: string; skipped: FileSkip[] }> {
  let message = fallback
  let skipped: FileSkip[] = []
  try {
    const detail = (await response.json())?.detail
    if (typeof detail === "string") {
      message = detail
    } else if (detail && typeof detail === "object" && typeof detail.message === "string") {
      message = detail.message
      if (Array.isArray(detail.skipped)) skipped = detail.skipped
    }
  } catch {
    // Not JSON: keep the fallback.
  }
  return { message, skipped }
}
