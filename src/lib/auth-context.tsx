"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { getToken, setToken, clearToken } from "./auth";
import { loginAPI } from "./api";

interface AuthContextValue {
  status: "loading" | "authenticated" | "unauthenticated";
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"loading" | "authenticated" | "unauthenticated">("loading");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: localStorage isn't readable during SSR/initial render, so auth status must resolve after mount
    setStatus(getToken() ? "authenticated" : "unauthenticated");
  }, []);

  // Cross-tab / apiFetch-triggered logout: react to token removal from anywhere.
  useEffect(() => {
    const interval = setInterval(() => {
      const loggedIn = !!getToken();
      setStatus((current) => {
        if (current === "loading") return current;
        const shouldBe = loggedIn ? "authenticated" : "unauthenticated";
        return current === shouldBe ? current : shouldBe;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const login = async (username: string, password: string) => {
    const token = await loginAPI(username, password);
    setToken(token);
    setStatus("authenticated");
  };

  const logout = () => {
    clearToken();
    setStatus("unauthenticated");
  };

  return <AuthContext.Provider value={{ status, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
