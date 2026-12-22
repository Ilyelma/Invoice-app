"use client";
import { ArrowDown, ArrowUp, Check, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, Money, PeriodPicker, currentMonthPeriod, frDate, frDateTime, periodRange, today, useAction, useLoad } from "@/client/ui";
import { STATUS_LABEL, type Status } from "@/client/types";
import { formatCents, formatRate, parseCents } from "@/lib/money";

type Row = {
  id: string; number: string; issueDate: string; clientName: string; status: Status; paymentMethod: string; chequeBatch: string; vatRateBp: number;
  htCents: number; vatCents: number; ttcCents: number; checked: boolean; checkedAt: string | null; checkedByName: string; note: string; modifiedAfterCheck: boolean;
};
type RateTotal = { vatRateBp: number; htCents: number; vatCents: number; ttcCents: number; count: number };
type Batch = { chequeBatch: string; count: number; checked: number; ttcCents: number };
type Expense = { id: string; date: string; label: string; amountCents: number; note: string };
type Declaration = {
  rows: Row[]; remainingToCheck: number; modifiedAfterCheck: number; chequeBatches: Batch[]; expenses: Expense[]; expensesTotalCents: number;
  totals: { htCents: number; vatCents: number; ttcCents: number; count: number; byRate: RateTotal[] };
};

// Colonnes du tableau : affichage et ordre choisis par l'utilisateur, mémorisés dans ce navigateur.
const COLUMNS = [
  { key: "tick", label: "Pointé" }, { key: "number", label: "Numéro" }, { key: "date", label: "Date" }, { key: "client", label: "Client" },
  { key: "ht", label: "Total HT" }, { key: "tva", label: "TVA" }, { key: "ttc", label: "Total TTC" },
  { key: "status", label: "Statut" }, { key: "payment", label: "Paiement" }, { key: "batch", label: "Remise de chèques" },
  { key: "checkedAt", label: "Pointage" }, { key: "note", label: "Note (réf. opération)" },
];
const COLS_KEY = "colonnes-declaration";
type ColPrefs = { order: string[]; hidden: string[] };
const DEFAULT_COLS: ColPrefs = { order: COLUMNS.map((c) => c.key), hidden: ["payment"] };
const plain = (cents: number) => formatCents(cents).replace(/\u202f/g, "");

export default function DeclarationPage() {
  const { company, canWrite } = useSession();
  const [period, setPeriod] = useState(currentMonthPeriod());
  const [filter, setFilter] = useState("toutes");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [batch, setBatch] = useState("");
  const [withCheck, setWithCheck] = useState(true);
  const [cols, setCols] = useState<ColPrefs>(DEFAULT_COLS);
  const [showCols, setShowCols] = useState(false);
  const { from, to } = periodRange(period.kind, period.year, period.index, period.from, period.to);
  const params = { companyId: company.id, from, to, filter };
  const { data, error, reload } = useLoad(() => (from && to ? api<Declaration>("/declaration" + qs(params)) : Promise.resolve(null)), [company.id, from, to, filter]);
  const act = useAction();
  const cur = company.currencyLabel;
  const rates = data?.totals.byRate.map((r) => r.vatRateBp) ?? [];

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(COLS_KEY) ?? "null") as ColPrefs | null;
      // Colonnes ajoutées depuis l'enregistrement : à la fin, visibles
      if (p) setCols({ order: [...p.order.filter((k) => DEFAULT_COLS.order.includes(k)), ...DEFAULT_COLS.order.filter((k) => !p.order.includes(k))], hidden: p.hidden });
    } catch {}
  }, []);
  const saveCols = (p: ColPrefs) => { setCols(p); localStorage.setItem(COLS_KEY, JSON.stringify(p)); };
  const toggleCol = (k: string) => saveCols({ ...cols, hidden: cols.hidden.includes(k) ? cols.hidden.filter((x) => x !== k) : [...cols.hidden, k] });
  const moveCol = (i: number, d: number) => { const o = [...cols.order]; [o[i], o[i + d]] = [o[i + d], o[i]]; saveCols({ ...cols, order: o }); };
  const visible = cols.order.filter((k) => !cols.hidden.includes(k));

  const reconcile = (id: string, body: { checked?: boolean; note?: string }) =>
    act.run(async () => { await api(`/invoices/${id}/reconciliation`, { method: "PUT", body }); reload(); });
  const checkBatch = (b: string) => act.run(async () => {
    const todo = data!.rows.filter((r) => r.chequeBatch === b && !r.checked);
    await Promise.all(todo.map((r) => api(`/invoices/${r.id}/reconciliation`, { method: "PUT", body: { checked: true } })));
    reload();
  });

  // Filtres d'affichage (le pointage est filtré par le serveur, le reste ici)
  const needle = q.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((r) =>
    (!needle || r.number.toLowerCase().includes(needle) || r.clientName.toLowerCase().includes(needle)) &&
    (!status || r.status === status) &&
    (!batch || (batch === "-" ? !r.chequeBatch : r.chequeBatch === batch)));
  const filtered = !!(needle || status || batch || filter !== "toutes");
  const shown = {
    htCents: rows.reduce((s, r) => s + r.htCents, 0), ttcCents: rows.reduce((s, r) => s + r.ttcCents, 0),
    vat: (rate: number) => rows.reduce((s, r) => s + (r.vatRateBp === rate ? r.vatCents : 0), 0),
  };

  const headers: Record<string, ReactNode> = {
    tick: <th key="tick" style={{ width: 1 }}>Pointé</th>, number: <th key="number">Numéro</th>, date: <th key="date">Date</th>, client: <th key="client">Client</th>,
    ht: <th key="ht" className="right">Total HT</th>, tva: rates.map((r) => <th key={"tva" + r} className="right">TVA {formatRate(r)}</th>),
    ttc: <th key="ttc" className="right">Total TTC</th>, status: <th key="status">Statut</th>, payment: <th key="payment">Paiement</th>,
    batch: <th key="batch">Remise</th>, checkedAt: <th key="checkedAt">Pointage</th>, note: <th key="note">Note (réf. opération)</th>,
  };
  const cell = (k: string, r: Row): ReactNode => {
    switch (k) {
      case "tick": return (
        <td key={k}>
          <button className="tick" aria-pressed={r.checked} disabled={!canWrite || act.busy} onClick={() => reconcile(r.id, { checked: !r.checked })}
            aria-label={`${r.checked ? "Dépointer" : "Pointer"} ${r.number}`} title={r.checked ? "Pointée : montant retrouvé sur le relevé" : "Pointer"}>
            <Check size={16} strokeWidth={2} aria-hidden />
          </button>
        </td>);
      case "number": return <td key={k}><Link href={`/factures/${r.id}`}>{r.number}</Link></td>;
      case "date": return <td key={k}>{frDate(r.issueDate)}</td>;
      case "client": return <td key={k}>{r.clientName}</td>;
      case "ht": return <td key={k} className="right"><Money cents={r.htCents} /></td>;
      case "tva": return rates.map((rate) => <td key={"tva" + rate} className="right">{r.vatRateBp === rate ? <Money cents={r.vatCents} /> : ""}</td>);
      case "ttc": return <td key={k} className="right"><Money cents={r.ttcCents} /></td>;
      case "status": return <td key={k}><span className={"badge " + (r.status === "PAYEE" ? "ok" : "no")}>{STATUS_LABEL[r.status]}</span></td>;
      case "payment": return <td key={k}>{r.paymentMethod}</td>;
      case "batch": return <td key={k}>{r.chequeBatch && <button className="chip" onClick={() => setBatch(r.chequeBatch)} title="Afficher seulement cette remise">{r.chequeBatch}</button>}</td>;
      case "checkedAt": return (
        <td key={k} className="small">
          {r.checkedAt && <span title={r.checkedByName}>{frDateTime(r.checkedAt)}</span>}
          {r.modifiedAfterCheck && <div><span className="badge alert" title="Re-cochez la case après vérification">Modifiée après pointage</span></div>}
        </td>);
      case "note": return (
        <td key={k}>
          <input defaultValue={r.note} key={r.note} disabled={!canWrite} placeholder="Réf. opération" aria-label={`Note ${r.number}`}
            onBlur={(e) => e.target.value !== r.note && reconcile(r.id, { note: e.target.value })} />
        </td>);
    }
  };
  const colCount = visible.length - (visible.includes("tva") ? 1 - rates.length : 0);
  // Ligne de total : libellé sur les colonnes avant le premier montant, montants sous leurs colonnes
  const money = ["ht", "tva", "ttc"];
  const lead = Math.max(1, visible.findIndex((k) => money.includes(k)));
  const first = money.includes(visible[0]); // montant en première colonne : libellé sur sa propre ligne
  const totalRow = (label: string, t: { htCents: number; ttcCents: number; vat: (rate: number) => number }) => (
    <>
    {first && <tr><td colSpan={colCount}>{label}</td></tr>}
    <tr>
      {!first && <td colSpan={lead}>{label}</td>}
      {visible.slice(first ? 0 : lead).map((k) =>
        k === "ht" ? <td key={k} className="right"><Money cents={t.htCents} /></td>
          : k === "tva" ? rates.map((rate) => <td key={"tva" + rate} className="right"><Money cents={t.vat(rate)} /></td>)
            : k === "ttc" ? <td key={k} className="right"><Money cents={t.ttcCents} label={cur} /></td>
              : <td key={k} />)}
    </tr>
    </>
  );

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
          <option value="toutes">Pointées et non pointées</option><option value="pointees">Pointées</option><option value="non_pointees">Non pointées</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut">
          <option value="">Tous statuts</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Remise de chèques">
          <option value="">Toutes remises</option><option value="-">Sans remise</option>
          {data?.chequeBatches.map((b) => <option key={b.chequeBatch} value={b.chequeBatch}>Remise {b.chequeBatch}</option>)}
        </select>
        <input type="search" placeholder="Numéro ou client" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Numéro ou client" />
        {filtered && <button className="btn-ghost" onClick={() => { setFilter("toutes"); setStatus(""); setBatch(""); setQ(""); }}><X size={14} strokeWidth={1.5} aria-hidden />Effacer les filtres</button>}
        <div className="combo">
          <button className="btn-secondary" onClick={() => setShowCols(!showCols)} aria-expanded={showCols}>Colonnes</button>
          {showCols && (
            <div className="combo-list" style={{ minWidth: 280, padding: 8, maxHeight: "none" }} onMouseLeave={() => setShowCols(false)}>
              <div className="small muted" style={{ padding: "4px 8px" }}>Colonnes affichées et ordre</div>
              {cols.order.map((k, i) => (
                <div key={k} className="row" style={{ flexWrap: "nowrap", gap: 4, padding: "0 4px" }}>
                  <label className="check" style={{ flex: 1, padding: "4px" }}>
                    <input type="checkbox" checked={!cols.hidden.includes(k)} disabled={k === "number"} onChange={() => toggleCol(k)} /> {COLUMNS.find((c) => c.key === k)!.label}
                  </label>
                  <button className="btn-ghost" disabled={i === 0} onClick={() => moveCol(i, -1)} aria-label="Monter"><ArrowUp size={14} strokeWidth={1.5} aria-hidden /></button>
                  <button className="btn-ghost" disabled={i === cols.order.length - 1} onClick={() => moveCol(i, 1)} aria-label="Descendre"><ArrowDown size={14} strokeWidth={1.5} aria-hidden /></button>
                </div>
              ))}
              <button className="btn-ghost small" onClick={() => saveCols(DEFAULT_COLS)}>Rétablir par défaut</button>
            </div>
          )}
        </div>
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
              <thead><tr>{visible.map((k) => headers[k])}</tr></thead>
              <tbody>
                {rows.map((r) => <tr key={r.id} className={r.modifiedAfterCheck ? "warn" : ""}>{visible.map((k) => cell(k, r))}</tr>)}
                {rows.length === 0 && <tr><td colSpan={colCount} className="muted">Aucune facture.</td></tr>}
              </tbody>
              <tfoot>
                {filtered && totalRow(`Total affiché (${rows.length} factures)`, shown)}
                {totalRow(`Total de la période (${data.totals.count} factures)`, {
                  htCents: data.totals.htCents, ttcCents: data.totals.ttcCents,
                  vat: (rate) => data.totals.byRate.find((r) => r.vatRateBp === rate)?.vatCents ?? 0,
                })}
              </tfoot>
            </table>
          </div>

          <div className="row" style={{ alignItems: "flex-start", marginTop: 16, gap: 16 }}>
            <div className="card" style={{ flex: "1 1 420px", maxWidth: 560, margin: 0 }}>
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
              <p className="muted small">Les totaux portent sur toute la période, quels que soient les filtres.</p>
            </div>

            <div className="card" style={{ flex: "1 1 420px", maxWidth: 560, margin: 0 }}>
              <h2>Remises de chèques</h2>
              {data.chequeBatches.length === 0 ? (
                <p className="muted small">Aucune remise sur la période. Indiquez la remise dans la facture (paiement par chèque) : les chèques déposés ensemble sont totalisés ici, comme sur le relevé.</p>
              ) : (
                <table>
                  <thead><tr><th>Remise</th><th className="right">Chèques</th><th className="right">Total TTC</th><th>Pointage</th></tr></thead>
                  <tbody>
                    {data.chequeBatches.map((b) => (
                      <tr key={b.chequeBatch}>
                        <td><button className="chip" onClick={() => setBatch(b.chequeBatch)} title="Afficher ses factures">{b.chequeBatch}</button></td>
                        <td className="right">{b.count}</td>
                        <td className="right"><strong><Money cents={b.ttcCents} label={cur} /></strong></td>
                        <td>{b.checked === b.count ? <span className="badge ok">Pointée</span>
                          : <button className="btn-ghost small" disabled={!canWrite || act.busy} onClick={() => checkBatch(b.chequeBatch)}
                            title="Le total est sur le relevé : pointer tous ses chèques">Pointer la remise{b.checked ? ` (${b.checked}/${b.count})` : ""}</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <Expenses expenses={data.expenses} totalCents={data.expensesTotalCents} companyId={company.id} cur={cur} canWrite={canWrite} defaultDate={to <= today() ? to : today()} onChange={reload} />
        </>
      )}
    </>
  );
}

/** Dépenses de l'entreprise relevées sur le relevé, saisies à la main. */
function Expenses({ expenses, totalCents, companyId, cur, canWrite, defaultDate, onChange }: {
  expenses: Expense[]; totalCents: number; companyId: string; cur: string; canWrite: boolean; defaultDate: string; onChange: () => void;
}) {
  const act = useAction();
  const blank = { date: defaultDate, label: "", amount: "", note: "" };
  const [draft, setDraft] = useState(blank);
  useEffect(() => setDraft((d) => ({ ...d, date: defaultDate })), [defaultDate]);

  const save = (e: Expense, p: Partial<{ date: string; label: string; amount: string; note: string }>) => act.run(async () => {
    const amountCents = p.amount === undefined ? e.amountCents : parseCents(p.amount);
    if (amountCents === null) throw new Error("Montant invalide.");
    await api(`/expenses/${e.id}`, { method: "PUT", body: { date: p.date ?? e.date.slice(0, 10), label: p.label ?? e.label, amountCents, note: p.note ?? e.note } });
    onChange();
  });
  const add = () => act.run(async () => {
    const amountCents = parseCents(draft.amount);
    if (!draft.label.trim()) throw new Error("Le nom du fournisseur est obligatoire.");
    if (amountCents === null) throw new Error("Montant invalide.");
    await api("/expenses", { body: { companyId, date: draft.date, label: draft.label, amountCents, note: draft.note } });
    setDraft({ ...blank, date: draft.date });
    onChange();
  });
  const remove = (e: Expense) => act.run(async () => { await api(`/expenses/${e.id}`, { method: "DELETE" }); onChange(); });

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h2>Dépenses du relevé</h2>
      <ErrorBox error={act.error} />
      <div className="table-wrap">
        <table>
          <thead><tr><th style={{ width: 160 }}>Date</th><th>Fournisseur</th><th className="right" style={{ width: 160 }}>Montant</th><th>Note</th><th style={{ width: 48 }} /></tr></thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id + e.amountCents + e.date + e.label + e.note}>
                <td><input type="date" defaultValue={e.date.slice(0, 10)} disabled={!canWrite} aria-label="Date"
                  onBlur={(ev) => ev.target.value && ev.target.value !== e.date.slice(0, 10) && save(e, { date: ev.target.value })} /></td>
                <td><input defaultValue={e.label} disabled={!canWrite} aria-label="Fournisseur" onBlur={(ev) => ev.target.value !== e.label && save(e, { label: ev.target.value })} /></td>
                <td><input defaultValue={plain(e.amountCents)} disabled={!canWrite} inputMode="decimal" className="right" aria-label="Montant"
                  onBlur={(ev) => parseCents(ev.target.value) !== e.amountCents && save(e, { amount: ev.target.value })} /></td>
                <td><input defaultValue={e.note} disabled={!canWrite} aria-label="Note" onBlur={(ev) => ev.target.value !== e.note && save(e, { note: ev.target.value })} /></td>
                <td>{canWrite && <button className="btn-ghost" disabled={act.busy} onClick={() => remove(e)} aria-label={`Supprimer ${e.label}`}><X size={16} strokeWidth={1.5} aria-hidden /></button>}</td>
              </tr>
            ))}
            {canWrite && (
              <tr>
                <td><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} aria-label="Date de la nouvelle dépense" /></td>
                <td><input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Nom du fournisseur" aria-label="Fournisseur de la nouvelle dépense" /></td>
                <td><input value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} inputMode="decimal" className="right" placeholder="0,00" aria-label="Montant de la nouvelle dépense"
                  onKeyDown={(e) => e.key === "Enter" && add()} /></td>
                <td><input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Réf. opération" aria-label="Note de la nouvelle dépense"
                  onKeyDown={(e) => e.key === "Enter" && add()} /></td>
                <td><button className="btn-ghost" disabled={act.busy} onClick={add} aria-label="Ajouter la dépense"><Plus size={16} strokeWidth={1.5} aria-hidden /></button></td>
              </tr>
            )}
            {!canWrite && expenses.length === 0 && <tr><td colSpan={5} className="muted">Aucune dépense.</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={2}>Total des dépenses ({expenses.length})</td><td className="right"><Money cents={totalCents} label={cur} /></td><td colSpan={2} /></tr></tfoot>
        </table>
      </div>
    </div>
  );
}
