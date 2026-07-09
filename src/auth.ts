import { API_BASE_URL } from "./config";

const TOKEN_KEY = "pflegedienst_access_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export function isLoggedIn(): boolean {
  return !!getToken();
}

export async function loginAPI(username: string, password: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    throw new Error("Benutzername oder Passwort ist falsch.");
  }

  const data = await response.json();
  setToken(data.access_token);
}

export function logout() {
  clearToken();
  window.location.reload();
}
