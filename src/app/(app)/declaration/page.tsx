"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, Money, PeriodPicker, currentMonthPeriod, frDate, frDateTime, periodRange, useAction, useLoad } from "@/client/ui";
import { STATUS_LABEL, type Status } from "@/client/types";
import { formatRate } from "@/lib/money";

type Row = {
  id: string; number: string; issueDate: string; clientName: string; status: Status; vatRateBp: number;
  htCents: number; vatCents: number; ttcCents: number; checked: boolean; checkedAt: string | null; checkedByName: string; note: string; modifiedAfterCheck: boolean;
};
type RateTotal = { vatRateBp: number; htCents: number; vatCents: number; ttcCents: number; count: number };
type Declaration = {
  rows: Row[]; remainingToCheck: number; modifiedAfterCheck: number;
  totals: { htCents: number; vatCents: number; ttcCents: number; count: number; byRate: RateTotal[] };
};

export default function DeclarationPage() {
  const { company, canWrite } = useSession();
  const [period, setPeriod] = useState(currentMonthPeriod());
  const [filter, setFilter] = useState("toutes");
  const [withCheck, setWithCheck] = useState(true);
  const { from, to } = periodRange(period.kind, period.year, period.index, period.from, period.to);
  const params = { companyId: company.id, from, to, filter };
  const { data, error, reload } = useLoad(() => (from && to ? api<Declaration>("/declaration" + qs(params)) : Promise.resolve(null)), [company.id, from, to, filter]);
  const act = useAction();
  const cur = company.currencyLabel;
  const rates = data?.totals.byRate.map((r) => r.vatRateBp) ?? [];

  const reconcile = (id: string, body: { checked?: boolean; note?: string }) =>
    act.run(async () => { await api(`/invoices/${id}/reconciliation`, { method: "PUT", body }); reload(); });

  const exportQs = qs({ ...params, pointage: withCheck ? 1 : 0 });
  return (
    <>
      <div className="page-head">
        <h1>Déclaration</h1>
        <span className="muted small">{company.name}</span>
      </div>
      <div className="toolbar">
        <PeriodPicker value={period} onChange={setPeriod} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Pointage">
          <option value="toutes">Toutes</option><option value="pointees">Pointées</option><option value="non_pointees">Non pointées</option>
        </select>
        <div className="spacer" />
        <label className="check"><input type="checkbox" checked={withCheck} onChange={(e) => setWithCheck(e.target.checked)} /> Exporter le pointage</label>
        <a className="btn-secondary" href={"/api/exports/declaration.xlsx" + exportQs}>Excel</a>
        <a className="btn-secondary" href={"/api/exports/declaration.pdf" + exportQs} target="_blank" rel="noreferrer">PDF</a>
      </div>
      <ErrorBox error={error || act.error} />
      {data && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <span className={"badge " + (data.remainingToCheck ? "no" : "ok")}>Reste à pointer : {data.remainingToCheck} / {data.totals.count}</span>
            {data.modifiedAfterCheck > 0 && <span className="badge alert">{data.modifiedAfterCheck} facture(s) modifiée(s) après pointage : à revérifier</span>}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pointé</th><th>Numéro</th><th>Date</th><th>Client</th><th className="right">Total HT</th>
                  {rates.map((r) => <th key={r} className="right">TVA {formatRate(r)}</th>)}
                  <th className="right">Total TTC</th><th>Statut</th><th>Pointage</th><th>Note (réf. opération)</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className={r.modifiedAfterCheck ? "warn" : ""}>
                    <td>
                      <button className="tick" aria-pressed={r.checked} disabled={!canWrite || act.busy} onClick={() => reconcile(r.id, { checked: !r.checked })}
                        aria-label={`${r.checked ? "Dépointer" : "Pointer"} ${r.number}`} title={r.checked ? "Pointée : montant retrouvé sur le relevé" : "Pointer"}>
                        <Check size={16} strokeWidth={2} aria-hidden />
                      </button>
                    </td>
                    <td><Link href={`/factures/${r.id}`}>{r.number}</Link></td>
                    <td>{frDate(r.issueDate)}</td>
                    <td>{r.clientName}</td>
                    <td className="right"><Money cents={r.htCents} /></td>
                    {rates.map((rate) => <td key={rate} className="right">{r.vatRateBp === rate ? <Money cents={r.vatCents} /> : ""}</td>)}
                    <td className="right"><Money cents={r.ttcCents} /></td>
                    <td><span className={"badge " + (r.status === "PAYEE" ? "ok" : "no")}>{STATUS_LABEL[r.status]}</span></td>
                    <td className="small">
                      {r.checkedAt && <span title={r.checkedByName}>{frDateTime(r.checkedAt)}</span>}
                      {r.modifiedAfterCheck && <div><span className="badge alert" title="Re-cochez la case après vérification">Modifiée après pointage</span></div>}
                    </td>
                    <td>
                      <input defaultValue={r.note} key={r.note} disabled={!canWrite} placeholder="Réf. opération" aria-label={`Note ${r.number}`}
                        onBlur={(e) => e.target.value !== r.note && reconcile(r.id, { note: e.target.value })} />
                    </td>
                  </tr>
                ))}
                {data.rows.length === 0 && <tr><td colSpan={9 + rates.length} className="muted">Aucune facture.</td></tr>}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>Total de la période ({data.totals.count} factures)</td>
                  <td className="right"><Money cents={data.totals.htCents} /></td>
                  {data.totals.byRate.map((r) => <td key={r.vatRateBp} className="right"><Money cents={r.vatCents} /></td>)}
                  <td className="right"><Money cents={data.totals.ttcCents} label={cur} /></td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="card" style={{ marginTop: 16, maxWidth: 560 }}>
            <h2>Récapitulatif TVA</h2>
            <table>
              <thead><tr><th>Taux</th><th className="right">Factures</th><th className="right">Base HT</th><th className="right">TVA</th><th className="right">TTC</th></tr></thead>
              <tbody>
                {data.totals.byRate.map((r) => (
                  <tr key={r.vatRateBp}><td>{formatRate(r.vatRateBp)}</td><td className="right">{r.count}</td><td className="right"><Money cents={r.htCents} /></td><td className="right"><Money cents={r.vatCents} /></td><td className="right"><Money cents={r.ttcCents} /></td></tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total</td><td className="right">{data.totals.count}</td><td className="right"><Money cents={data.totals.htCents} /></td><td className="right"><Money cents={data.totals.vatCents} /></td><td className="right"><Money cents={data.totals.ttcCents} label={cur} /></td></tr></tfoot>
            </table>
            <p className="muted small">Les totaux portent sur toute la période, quel que soit le filtre de pointage.</p>
          </div>
        </>
      )}
    </>
  );
}
