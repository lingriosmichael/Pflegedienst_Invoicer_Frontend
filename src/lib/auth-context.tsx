"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { getToken, setToken, clearToken, getUsernameFromToken, getDisplayNameFromToken, AUTH_CHANGED_EVENT } from "./auth";
import { loginAPI } from "./api";

interface AuthContextValue {
  status: "loading" | "authenticated" | "unauthenticated";
  username: string | null;
  /** The person's name for display, or null for role accounts ("admin"). */
  displayName: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"loading" | "authenticated" | "unauthenticated">("loading");
  const [username, setUsername] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: localStorage isn't readable during SSR/initial render, so auth status must resolve after mount
    setStatus(getToken() ? "authenticated" : "unauthenticated");
    setUsername(getUsernameFromToken());
    setDisplayName(getDisplayNameFromToken());
  }, []);

  // React immediately to token changes triggered anywhere: apiFetch clearing an
  // expired token on 401 (same tab, via AUTH_CHANGED_EVENT) or another tab
  // logging in/out (cross-tab, via the native storage event).
  useEffect(() => {
    const sync = () => {
      const loggedIn = !!getToken();
      setStatus((current) => {
        if (current === "loading") return current;
        const shouldBe = loggedIn ? "authenticated" : "unauthenticated";
        return current === shouldBe ? current : shouldBe;
      });
      setUsername(getUsernameFromToken());
      setDisplayName(getDisplayNameFromToken());
    };
    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const login = async (usernameInput: string, password: string) => {
    const token = await loginAPI(usernameInput, password);
    setToken(token);
    setStatus("authenticated");
    setUsername(getUsernameFromToken());
    setDisplayName(getDisplayNameFromToken());
  };

  const logout = () => {
    clearToken();
    setStatus("unauthenticated");
    setUsername(null);
    setDisplayName(null);
  };

  return (
    <AuthContext.Provider value={{ status, username, displayName, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
