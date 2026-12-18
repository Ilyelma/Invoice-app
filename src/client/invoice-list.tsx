"use client";
import Link from "next/link";
import { useState } from "react";
import { api, qs } from "./api";
import { useSession } from "./session";
import { ErrorBox, Money, PeriodPicker, currentMonthPeriod, frDate, periodRange, useLoad, type PeriodKind } from "./ui";
import { STATUS_LABEL, type Invoice } from "./types";

type List = { items: Invoice[]; total: number; page: number; perPage: number };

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
  const { from, to } = periodRange(period.kind, period.year, period.index, period.from, period.to);
  const filters = { companyId: cid, from, to, q, status };
  const { data, error } = useLoad(() => api<List>("/invoices" + qs({ ...filters, page, perPage: 50 })), [cid, from, to, q, status, page]);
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
        <input type="search" placeholder="Numéro ou client…" value={q} onChange={(e) => reset(setQ)(e.target.value)} aria-label="Numéro ou client" />
        <select value={status} onChange={(e) => reset(setStatus)(e.target.value)} aria-label="Statut">
          <option value="">Tous statuts</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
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
          <thead><tr><th>Numéro</th><th>Date</th><th>Client</th><th className="right">Total HT</th><th className="right">TVA</th><th className="right">Total TTC</th><th>Statut</th><th /></tr></thead>
          <tbody>
            {data?.items.map((i) => (
              <tr key={i.id}>
                <td><Link href={`/factures/${i.id}`}><strong>{i.number}</strong></Link></td>
                <td>{frDate(i.issueDate)}</td>
                <td>{i.clientName}</td>
                <td className="right"><Money cents={i.totalHtCents} /></td>
                <td className="right"><Money cents={i.totalVatCents} /></td>
                <td className="right"><Money cents={i.totalTtcCents} label={cur} /></td>
                <td><span className={"badge " + (i.status === "PAYEE" ? "ok" : "no")}>{STATUS_LABEL[i.status]}</span></td>
                <td className="right"><a className="btn-ghost" href={`/api/invoices/${i.id}/pdf`} target="_blank" rel="noreferrer">PDF</a></td>
              </tr>
            ))}
            {data?.items.length === 0 && <tr><td colSpan={8} className="muted">Aucune facture pour ces critères.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && (
        <div className="row" style={{ marginTop: 10 }}>
          <span className="muted small">{data.total} facture(s)</span>
          <div className="spacer" />
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Précédent</button>
          <span className="small">Page {page} / {pages}</span>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivant ›</button>
        </div>
      )}
    </>
  );
}
