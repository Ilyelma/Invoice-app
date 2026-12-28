"use client";
import { Archive, Calculator, ClipboardList, FilePlus2, FileText, LayoutDashboard, LogOut, Menu, Moon, Package, Receipt, Settings, Sun, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { SessionProvider, useSession } from "@/client/session";
import { api } from "@/client/api";
import { ROLE_LABEL } from "@/client/types";
import { GlobalSearch } from "@/client/global-search";

// Groupes purement visuels : mêmes liens, même ordre.
const NAV = [
  { title: "", items: [
    { href: "/tableau-de-bord", label: "Tableau de bord", icon: LayoutDashboard },
    { href: "/factures/nouvelle", label: "Nouvelle facture", icon: FilePlus2, write: true },
    { href: "/calcul-lot", label: "Calcul de lot", icon: Calculator, write: true },
    { href: "/factures", label: "Factures", icon: FileText },
    { href: "/archive", label: "Archive", icon: Archive },
    { href: "/declaration", label: "Déclaration", icon: Receipt },
    { href: "/a-faire", label: "Factures à faire", icon: ClipboardList },
  ] },
  { title: "Catalogue", items: [
    { href: "/produits", label: "Produits", icon: Package },
    { href: "/clients", label: "Clients", icon: Users },
  ] },
  { title: "Réglages", items: [
    { href: "/parametres", label: "Paramètres", icon: Settings },
  ] },
];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

function Shell({ children }: { children: ReactNode }) {
  const { me, companies, company, setCompanyId, canWrite } = useSession();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/factures" ? path === href || /^\/factures\/(?!nouvelle)/.test(path) : path.startsWith(href));
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const toggleTheme = () => {
    const t = dark ? "light" : "dark";
    document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); setDark(!dark);
  };
  const logout = async () => { await api("/auth/logout", { method: "POST" }); window.location.href = "/login"; };

  return (
    <div className="shell" style={{ ["--brand" as string]: company.color }}>
      <aside className={"sidebar" + (open ? " open" : "")}>
        <div className="company-switch">
          <div className="brand-mark" aria-hidden>{initials(company.name)}</div>
          <label htmlFor="company">Entreprise active</label>
          <select id="company" value={company.id} onChange={(e) => setCompanyId(e.target.value)}>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <nav onClick={() => setOpen(false)}>
          {NAV.map((g) => (
            <div key={g.title} className="nav-group">
              {g.title && <div className="nav-title">{g.title}</div>}
              {g.items.filter((n) => !n.write || canWrite).map((n) => (
                <Link key={n.href} href={n.href} className={active(n.href) ? "active" : ""}>
                  <n.icon size={16} strokeWidth={1.75} aria-hidden />{n.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="me">
          <span className="avatar" aria-hidden>{initials(me.name)}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="me-name">{me.name}</div>
            <div className="muted small">{ROLE_LABEL[me.role]}</div>
          </div>
          <button className="btn-ghost" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} strokeWidth={1.75} aria-hidden /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn-ghost menu-btn" onClick={() => setOpen(!open)} aria-label="Menu"><Menu size={16} strokeWidth={1.5} aria-hidden /></button>
          <span className="company-badge"><span className="dot" />{company.name}</span>
          <GlobalSearch />
          <button className="btn-ghost" onClick={toggleTheme} aria-label={dark ? "Passer en mode clair" : "Passer en mode sombre"} title={dark ? "Mode clair" : "Mode sombre"}>
            {dark ? <Sun size={16} strokeWidth={1.75} aria-hidden /> : <Moon size={16} strokeWidth={1.75} aria-hidden />}
          </button>
          <button className="btn-ghost mobile-only" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} strokeWidth={1.75} aria-hidden /></button>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return <SessionProvider><Shell>{children}</Shell></SessionProvider>;
}
