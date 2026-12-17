// German text for a failed backend call (glossary-de.md §8). Pure; covered by
// error-text.test.ts (`npm test`).
//
// The backend's deliberate refusals (HTTPException with a German `detail`)
// are meant for staff and are shown as they are. Everything else — 5xx,
// English details ("Patient not found", "Operation failed; verify input…"),
// FastAPI's validation bodies, HTML error pages — gets one calm German
// sentence instead of technical text.

export const GENERIC_ERROR =
  "Das hat nicht geklappt. Bitte versuchen Sie es erneut. Wenn es wieder passiert, wenden Sie sich an die Systembetreuung."

export const SESSION_EXPIRED = "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an."

// Common German words and letters. English backend texts contain none of
// them ("Patient" alone is no proof: "Patient not found").
const GERMAN = /[äöüßÄÖÜ]|\b(bitte|nicht|kein|keine|keinen|der|die|das|den|dem|des|ist|sind|wurde|wurden|kann|können|für|und|oder|mit|bei|zuerst|noch|schon|bereits|wird|werden|diese|dieser|dieses|einer|eines)\b/i

export function looksGerman(text: string): boolean {
  return GERMAN.test(text)
}

/** The message staff see for a failed call with this status and `detail`. */
export function errorText(status: number, detail: string | null | undefined): string {
  if (status === 401) return SESSION_EXPIRED
  if (status >= 500) return GENERIC_ERROR
  const text = detail?.trim()
  return text && looksGerman(text) ? text : GENERIC_ERROR
}

/**
 * The text to show for any thrown error: a backend error's message (already
 * German, see `errorText`), a German message from our own code, else
 * `fallback`. A dropped connection ("Failed to fetch", "Load failed") never
 * reaches the screen.
 */
export function messageOf(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback
  if (typeof (error as { status?: unknown }).status === "number") return error.message || fallback
  return looksGerman(error.message) ? error.message : fallback
}
