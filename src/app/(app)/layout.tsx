"use client";
import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SessionProvider, useSession } from "@/client/session";
import { api } from "@/client/api";
import { ROLE_LABEL } from "@/client/types";
import { GlobalSearch } from "@/client/global-search";

const NAV = [
  { href: "/tableau-de-bord", label: "Tableau de bord" },
  { href: "/factures/nouvelle", label: "Nouvelle facture", write: true },
  { href: "/factures", label: "Factures" },
  { href: "/archive", label: "Archive" },
  { href: "/declaration", label: "Déclaration" },
  { href: "/produits", label: "Produits" },
  { href: "/clients", label: "Clients" },
  { href: "/parametres", label: "Paramètres" },
];

function Shell({ children }: { children: ReactNode }) {
  const { me, companies, company, setCompanyId, canWrite } = useSession();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/factures" ? path === href || /^\/factures\/(?!nouvelle)/.test(path) : path.startsWith(href));
  const logout = async () => { await api("/auth/logout", { method: "POST" }); window.location.href = "/login"; };

  return (
    <div className="shell" style={{ ["--brand" as string]: company.color }}>
      <aside className={"sidebar" + (open ? " open" : "")}>
        <div className="company-switch">
          <label htmlFor="company">Entreprise active</label>
          <select id="company" value={company.id} onChange={(e) => setCompanyId(e.target.value)}>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <nav onClick={() => setOpen(false)}>
          {NAV.filter((n) => !n.write || canWrite).map((n) => (
            <Link key={n.href} href={n.href} className={active(n.href) ? "active" : ""}>{n.label}</Link>
          ))}
        </nav>
        <div className="me">
          <div><strong>{me.name}</strong></div>
          <div className="muted small">{ROLE_LABEL[me.role]}</div>
          <button className="btn-ghost small" onClick={logout}>Se déconnecter</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn-ghost menu-btn" onClick={() => setOpen(!open)} aria-label="Menu"><Menu size={16} strokeWidth={1.5} aria-hidden /></button>
          <span className="company-badge"><span className="dot" />{company.name}</span>
          <GlobalSearch />
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return <SessionProvider><Shell>{children}</Shell></SessionProvider>;
}
