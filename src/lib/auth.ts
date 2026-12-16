const TOKEN_KEY = "pflegedienst_access_token";
export const AUTH_CHANGED_EVENT = "pflegedienst:auth-changed";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

export function clearToken() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

export function isLoggedIn(): boolean {
  return !!getToken();
}

/**
 * Decodes the `sub` (username) claim from the JWT payload for display only.
 * The signature isn't (and doesn't need to be) verified client-side — the
 * backend already validated it on login; this just reads what's already there.
 */
function readTokenClaims(): { sub?: string; name?: string } | null {
  const token = getToken();
  if (!token) return null;
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = decodeURIComponent(
      atob(normalized)
        .split("")
        .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")
    );
    return JSON.parse(decoded) as { sub?: string; name?: string };
  } catch {
    return null;
  }
}

export function getUsernameFromToken(): string | null {
  return readTokenClaims()?.sub ?? null;
}

// Account names that are roles, not people: never shown as a person's name.
const ROLE_WORDS = new Set(["admin", "administrator", "root", "user", "verwaltung", "synth", "test", "demo"]);

/**
 * The person's name for the sidebar profile, display only. Uses a `name`
 * claim if the backend ever adds one; otherwise derives it from the login
 * ("anna.schmidt" -> "Anna Schmidt"). Returns null for role accounts such as
 * "admin", so no placeholder name appears in the UI (glossary-de.md §2).
 */
export function getDisplayNameFromToken(): string | null {
  const claims = readTokenClaims();
  if (!claims) return null;
  if (claims.name?.trim()) return claims.name.trim();
  // For e-mail logins only the part before "@" can be a name.
  const parts = (claims.sub ?? "")
    .split("@")[0]
    .split(/[._\-\s]+/)
    .filter((part) => part && /^\p{L}+$/u.test(part) && !ROLE_WORDS.has(part.toLowerCase()));
  if (parts.length === 0) return null;
  return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(" ");
}
