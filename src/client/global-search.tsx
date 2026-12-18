"use client";
// Barre de recherche globale : factures de l'entreprise active et clients. Raccourci « / ».
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, qs } from "./api";
import { useSession } from "./session";
import { formatCents } from "@/lib/money";
import { frDate } from "./ui";
import { STATUS_LABEL, type Status } from "./types";

type Result = {
  invoices: { id: string; number: string; issueDate: string; clientName: string; totalTtcCents: number; status: Status }[];
  clients: { id: string; code: string; name: string; city: string }[];
};

export function GlobalSearch() {
  const { company } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) return setRes(null);
    const t = setTimeout(() => api<Result>("/search" + qs({ companyId: company.id, q })).then((r) => { setRes(r); setHl(0); }).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q, company.id]);

  const items = [
    ...(res?.invoices ?? []).map((i) => ({ href: `/factures/${i.id}`, key: i.id })),
    ...(res?.clients ?? []).map((c) => ({ href: `/factures?client=${c.id}`, key: c.id })),
  ];
  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHl((h) => Math.min(h + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && items[hl]) { e.preventDefault(); go(items[hl].href); }
    else if (e.key === "Escape") { setOpen(false); input.current?.blur(); }
  };

  let n = -1;
  return (
    <div className="combo global-search">
      <input ref={input} type="search" value={q} placeholder="Rechercher une facture ou un client" aria-label="Recherche globale"
        role="combobox" aria-expanded={open && !!res}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
      {!q && <kbd aria-hidden>/</kbd>}
      {open && res && (
        <ul className="combo-list" role="listbox">
          {res.invoices.length > 0 && <li className="muted small" aria-hidden>Factures · {company.name}</li>}
          {res.invoices.map((i) => { n++; const k = n; return (
            <li key={i.id} role="option" aria-selected={hl === k} className={hl === k ? "hl" : ""} onMouseEnter={() => setHl(k)} onMouseDown={(e) => { e.preventDefault(); go(items[k].href); }}>
              <span><strong>{i.number}</strong> · {i.clientName}</span>
              <span className="muted small num">{frDate(i.issueDate)} · {formatCents(i.totalTtcCents)} · {STATUS_LABEL[i.status]}</span>
            </li>); })}
          {res.clients.length > 0 && <li className="muted small" aria-hidden>Clients (voir leurs factures)</li>}
          {res.clients.map((c) => { n++; const k = n; return (
            <li key={c.id} role="option" aria-selected={hl === k} className={hl === k ? "hl" : ""} onMouseEnter={() => setHl(k)} onMouseDown={(e) => { e.preventDefault(); go(items[k].href); }}>
              <span>{c.name}</span><span className="muted small">{c.code} {c.city}</span>
            </li>); })}
          {!items.length && <li className="muted">Aucun résultat.</li>}
        </ul>
      )}
    </div>
  );
}
