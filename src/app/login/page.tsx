"use client";
import { useState } from "react";
import { api } from "@/client/api";

export default function LoginPage() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login || !password) return setError("Saisissez votre identifiant et votre mot de passe.");
    setBusy(true); setError("");
    try {
      await api("/auth/login", { body: { login, password } });
      window.location.href = "/tableau-de-bord";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={submit}>
        <div className="brand-mark" aria-hidden style={{ background: "var(--ink)" }}>F</div>
        <div>
          <h1>Facturation</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>Connectez-vous pour continuer.</p>
        </div>
        <label>Identifiant<input value={login} onChange={(e) => setLogin(e.target.value)} autoFocus autoComplete="username" /></label>
        <label>Mot de passe<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
      </form>
    </div>
  );
}
