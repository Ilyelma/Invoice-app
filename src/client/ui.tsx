"use client";
import { X } from "lucide-react";
// Petits composants partagés de l'interface.
import { useEffect, useState, type ReactNode } from "react";
import { formatCents } from "@/lib/money";

export const Money = ({ cents, label }: { cents: number; label?: string }) => (
  <span className="num">{formatCents(cents)}{label ? " " + label : ""}</span>
);

export const frDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "UTC" });
export const frDateTime = (iso: string) => new Date(iso).toLocaleString("fr-FR");
export const today = () => new Date().toLocaleDateString("sv-SE"); // date locale (AAAA-MM-JJ), pas UTC

export function ErrorBox({ error }: { error: string }) {
  return error ? <div className="alert alert-error" role="alert">{error}</div> : null;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="btn-ghost" onClick={onClose} aria-label="Fermer"><X size={16} strokeWidth={1.5} aria-hidden /></button></div>
        {children}
      </div>
    </div>
  );
}

const loaded = new Map<string, unknown>();

/** Charge une ressource de l'API ; `reload` pour rafraîchir.
 *  `key` : la dernière réponse pour cette clé s'affiche tout de suite au retour sur la page, puis est rafraîchie en fond. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[], key?: string) {
  const [data, setData] = useState<T | null>(() => (key && (loaded.get(key) as T)) || null);
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setError("");
    if (key && loaded.has(key)) setData(loaded.get(key) as T);
    load().then((d) => { if (key) loaded.set(key, d); if (alive) setData(d); }).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [...deps, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: () => setN((x) => x + 1), setData };
}

/** Exécute une action asynchrone avec état « en cours » et message d'erreur. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError("");
    try { return await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}

/** Période : mois, trimestre, année ou dates libres → { from, to } (AAAA-MM-JJ). */
export type PeriodKind = "mois" | "trimestre" | "annee" | "libre";
export function periodRange(kind: PeriodKind, year: number, index: number, from: string, to: string) {
  const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  if (kind === "mois") return { from: iso(year, index, 1), to: iso(year, index + 1, 0) };
  if (kind === "trimestre") return { from: iso(year, index * 3, 1), to: iso(year, index * 3 + 3, 0) };
  if (kind === "annee") return { from: iso(year, 0, 1), to: iso(year, 11, 31) };
  return { from, to };
}

export const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

export function PeriodPicker({ value, onChange }: {
  value: { kind: PeriodKind; year: number; index: number; from: string; to: string };
  onChange: (v: { kind: PeriodKind; year: number; index: number; from: string; to: string }) => void;
}) {
  const set = (p: Partial<typeof value>) => onChange({ ...value, ...p });
  const years = Array.from({ length: 8 }, (_, i) => new Date().getFullYear() + 1 - i);
  return (
    <div className="row">
      <select value={value.kind} onChange={(e) => set({ kind: e.target.value as PeriodKind, index: 0 })} aria-label="Type de période">
        <option value="mois">Mois</option><option value="trimestre">Trimestre</option>
        <option value="annee">Année</option><option value="libre">Dates libres</option>
      </select>
      {value.kind === "mois" && (
        <select value={value.index} onChange={(e) => set({ index: +e.target.value })} aria-label="Mois">
          {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
      )}
      {value.kind === "trimestre" && (
        <select value={value.index} onChange={(e) => set({ index: +e.target.value })} aria-label="Trimestre">
          {[1, 2, 3, 4].map((q, i) => <option key={q} value={i}>T{q}</option>)}
        </select>
      )}
      {value.kind !== "libre" ? (
        <select value={value.year} onChange={(e) => set({ year: +e.target.value })} aria-label="Année">
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
      ) : (
        <>
          <input type="date" value={value.from} onChange={(e) => set({ from: e.target.value })} aria-label="Du" />
          <input type="date" value={value.to} onChange={(e) => set({ to: e.target.value })} aria-label="Au" />
        </>
      )}
    </div>
  );
}

export function currentMonthPeriod() {
  const d = new Date();
  return { kind: "mois" as PeriodKind, year: d.getFullYear(), index: d.getMonth(), from: today().slice(0, 8) + "01", to: today() };
}
