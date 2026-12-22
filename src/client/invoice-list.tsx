"use client";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, qs } from "./api";
import { useSession } from "./session";
import { ErrorBox, Money, PeriodPicker, currentMonthPeriod, frDate, periodRange, type PeriodKind } from "./ui";
import { STATUS_LABEL, type Invoice } from "./types";

type Col = { key: string; label: string; sort?: string; right?: boolean; cell: (i: Invoice, cur: string) => React.ReactNode };
const COLUMNS: Col[] = [
  { key: "number", label: "Numéro", sort: "number", cell: (i) => <Link href={`/factures/${i.id}`}><strong>{i.number}</strong></Link> },
  { key: "date", label: "Date", sort: "issueDate", cell: (i) => frDate(i.issueDate) },
  { key: "client", label: "Client", sort: "clientName", cell: (i) => i.clientName },
  { key: "ht", label: "Total HT", sort: "totalHtCents", right: true, cell: (i) => <Money cents={i.totalHtCents} /> },
  { key: "tva", label: "TVA", sort: "totalVatCents", right: true, cell: (i) => <Money cents={i.totalVatCents} /> },
  { key: "ttc", label: "Total TTC", sort: "totalTtcCents", right: true, cell: (i, cur) => <Money cents={i.totalTtcCents} label={cur} /> },
  { key: "status", label: "Statut", sort: "status", cell: (i) => <span className={"badge " + (i.status === "PAYEE" ? "ok" : "no")}>{STATUS_LABEL[i.status]}</span> },
  { key: "payment", label: "Paiement", sort: "paymentMethod", cell: (i) => i.paymentMethod },
];
const COLS_KEY = "colonnes-factures"; // choix propre à chaque appareil
const DEFAULT_HIDDEN = ["payment"];

type List = { items: Invoice[]; total: number; page: number; perPage: number };

// Pages déjà vues gardées en mémoire : affichées tout de suite, puis rafraîchies en fond.
const cache = new Map<string, List>();
const remember = (url: string, l: List) => {
  cache.delete(url); cache.set(url, l);
  if (cache.size > 50) cache.delete(cache.keys().next().value!); // les plus anciennes partent
};

/**
 * Liste filtrable des factures.
 * - "factures" : entreprise active, filtres date / client / numéro / statut.
 * - "archive"  : lecture seule, choix de l'entreprise et d'une période, exports.
 */
export function InvoiceList({ mode }: { mode: "factures" | "archive" }) {
  const { company: active, companies } = useSession();
  const [companyId, setCompanyId] = useState(active.id);
  const cid = mode === "factures" ? active.id : companyId;
  const [period, setPeriod] = useState(mode === "archive" ? currentMonthPeriod() : { kind: "libre" as PeriodKind, year: new Date().getFullYear(), index: 0, from: "", to: "" });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ by: "issueDate", dir: "desc" as "asc" | "desc" });
  const [hidden, setHidden] = useState<string[]>(DEFAULT_HIDDEN);
  const [showCols, setShowCols] = useState(false);
  // Lien depuis la recherche globale : /factures?client=<id>
  const clientId = useSearchParams().get("client") ?? "";
  const router = useRouter();
  useEffect(() => { setPage(1); }, [clientId]);
  useEffect(() => {
    try { const h = localStorage.getItem(COLS_KEY); if (h) setHidden(JSON.parse(h)); } catch {}
  }, []);
  const toggleCol = (k: string) => {
    const h = hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k];
    setHidden(h); localStorage.setItem(COLS_KEY, JSON.stringify(h));
  };
  const sortBy = (by: string) => { setSort((s) => ({ by, dir: s.by === by && s.dir === "asc" ? "desc" : "asc" })); setPage(1); };
  const cols = COLUMNS.filter((c) => !hidden.includes(c.key));
  const { from, to } = periodRange(period.kind, period.year, period.index, period.from, period.to);
  const filters = { companyId: cid, from, to, q, status, clientId };
  const url = "/invoices" + qs({ ...filters, page, perPage: 50, sort: sort.by, dir: sort.dir });
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const hit = cache.get(url);
    if (hit) setData(hit);
    setError("");
    api<List>(url).then((d) => { remember(url, d); if (alive) setData(d); }).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [url]);
  const reset = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1;
  const cur = companies.find((c) => c.id === cid)?.currencyLabel ?? "";

  return (
    <>
      <div className="toolbar">
        {mode === "archive" && (
          <select value={companyId} onChange={(e) => reset(setCompanyId)(e.target.value)} aria-label="Entreprise">
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <PeriodPicker value={period} onChange={reset(setPeriod)} />
        <input type="search" placeholder="Numéro ou client" value={q} onChange={(e) => reset(setQ)(e.target.value)} aria-label="Numéro ou client" />
        <select value={status} onChange={(e) => reset(setStatus)(e.target.value)} aria-label="Statut">
          <option value="">Tous statuts</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {clientId && (
          <button className="chip" onClick={() => router.replace(window.location.pathname)}>
            Client : {data?.items[0]?.clientName ?? "…"} <X size={14} strokeWidth={1.5} aria-hidden />
          </button>
        )}
        <div className="combo">
          <button className="btn-secondary" onClick={() => setShowCols(!showCols)} aria-expanded={showCols}>Colonnes</button>
          {showCols && (
            <div className="combo-list" style={{ minWidth: 180 }} onMouseLeave={() => setShowCols(false)}>
              {COLUMNS.map((c) => (
                <label key={c.key} className="check" style={{ padding: "4px 8px" }}>
                  <input type="checkbox" checked={!hidden.includes(c.key)} disabled={c.key === "number"} onChange={() => toggleCol(c.key)} /> {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
        {mode === "archive" && (
          <>
            <div className="spacer" />
            <a className="btn-secondary" href={"/api/exports/invoices.csv" + qs(filters)}>Export CSV</a>
            <a className="btn-secondary" href={"/api/exports/invoices.zip" + qs(filters)}>ZIP des PDF</a>
          </>
        )}
      </div>
      <ErrorBox error={error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.key} className={c.right ? "right" : ""} aria-sort={sort.by === c.sort ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                  <button className="th-sort" onClick={() => c.sort && sortBy(c.sort)}>
                    {c.label}{sort.by === c.sort && (sort.dir === "asc" ? <ChevronUp size={14} strokeWidth={1.5} aria-hidden /> : <ChevronDown size={14} strokeWidth={1.5} aria-hidden />)}
                  </button>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.map((i) => (
              <tr key={i.id}>
                {cols.map((c) => <td key={c.key} className={c.right ? "right" : ""}>{c.cell(i, cur)}</td>)}
                <td className="right"><a className="btn-ghost" href={`/api/invoices/${i.id}/pdf`} target="_blank" rel="noreferrer">PDF</a></td>
              </tr>
            ))}
            {data?.items.length === 0 && <tr><td colSpan={cols.length + 1} className="muted">Aucune facture pour ces critères.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && (
        <div className="row" style={{ marginTop: 12 }}>
          <span className="muted small">{data.total} facture(s)</span>
          <div className="spacer" />
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden />Précédent</button>
          <span className="small">Page {page} / {pages}</span>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivant<ChevronRight size={16} strokeWidth={1.5} aria-hidden /></button>
        </div>
      )}
    </>
  );
}
