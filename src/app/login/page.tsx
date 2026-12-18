"use client";

import { useState, FormEvent, useEffect, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { CircleX } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function LoginPage() {
  const router = useRouter();
  const { status, login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/dashboard");
    }
  }, [status, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username, password);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Anmeldung fehlgeschlagen.");
      // M4: after a wrong password the field is emptied and focused, so the next try starts clean
      // (it used to keep the old text and only look selected, so typing appended to it).
      setPassword("");
      passwordRef.current?.focus();
    } finally {
      setLoading(false);
    }
  };

  // m13: with a valid token the app goes straight on; no login form flashes first.
  if (status !== "unauthenticated") {
    return <main className="flex min-h-screen flex-1 bg-app-radial" aria-busy="true" />;
  }

  return (
    // L1: anchored at a fixed top offset, so an error grows the card downwards
    // instead of moving the whole block up.
    <main className="flex min-h-screen flex-1 items-start justify-center bg-app-radial p-4 pt-[12vh]">
      <div className="flex w-full max-w-sm flex-col items-center gap-8">
        <Image
          src="/brand/logo.png"
          alt="Pflegedienst Jung – Häusliche Senioren- und Krankenpflege"
          width={240}
          height={92}
          priority
          className="h-auto w-[240px]"
        />

        <Card className="w-full">
          <CardHeader>
            <h1 className="text-center font-heading text-section font-semibold text-text-primary">Anmelden</h1>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="username">Benutzername</Label>
                <Input
                  id="username"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="password">Passwort</Label>
                <Input
                  id="password"
                  ref={passwordRef}
                  type="password"
                  aria-invalid={error ? true : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
              {error && (
                <Alert variant="destructive" role="alert">
                  <CircleX aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" disabled={loading || !username || !password} className="w-full">
                {loading ? "Anmelden…" : "Anmelden"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
