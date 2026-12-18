"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import type { Category, Company, Me, TaxRate } from "./types";

type Session = {
  me: Me;
  companies: Company[];
  company: Company; // entreprise active
  setCompanyId: (id: string) => void;
  taxRates: TaxRate[];
  categories: Category[];
  reload: () => Promise<void>;
  canWrite: boolean;
  isAdmin: boolean;
};

const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;

const KEY = "entreprise-active"; // propre à chaque appareil

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [companyId, setCompanyIdState] = useState<string | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const [m, cs, tr, cat] = await Promise.all([api<Me>("/auth/me"), api<Company[]>("/companies"), api<TaxRate[]>("/tax-rates"), api<Category[]>("/categories")]);
    setMe(m); setCompanies(cs); setTaxRates(tr); setCategories(cat);
  }, []);

  useEffect(() => {
    setCompanyIdState(localStorage.getItem(KEY));
    reload().catch((e) => setError(e.message));
  }, [reload]);

  const setCompanyId = (id: string) => { localStorage.setItem(KEY, id); setCompanyIdState(id); };

  if (error) return <div className="center-msg">{error}</div>;
  if (!me) return <div className="center-msg">Chargement…</div>;
  const active = companies.filter((c) => !c.archived);
  const company = active.find((c) => c.id === companyId) ?? active[0];
  if (!company) return <div className="center-msg">Aucune entreprise configurée. Lancez le seed ou créez-en une via l'API.</div>;

  return (
    <Ctx.Provider value={{ me, companies: active, company, setCompanyId, taxRates, categories, reload, canWrite: me.role !== "READER", isAdmin: me.role === "ADMIN" }}>
      {children}
    </Ctx.Provider>
  );
}
