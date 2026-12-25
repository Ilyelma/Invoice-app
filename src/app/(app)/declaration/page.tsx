"use client";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, Money, PeriodPicker, currentMonthPeriod, frDate, frDateTime, periodRange, today, useAction, useLoad } from "@/client/ui";
import { STATUS_LABEL, type Status } from "@/client/types";
import { formatCents, formatRate, parseCents } from "@/lib/money";
import { sortDeclarationRows } from "@/lib/declaration-sort";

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
  const { company, canWrite, me } = useSession();
  const [period, setPeriod] = useState(currentMonthPeriod());
  const [filter, setFilter] = useState("non_pointees"); // onglet : la page s'ouvre sur « À pointer »
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [batch, setBatch] = useState("");
  const [sort, setSort] = useState({ by: "", dir: "asc" as "asc" | "desc" }); // vide : date puis numéro
  const sortBy = (by: string) => setSort((s) => (s.by !== by ? { by, dir: "asc" } : s.dir === "asc" ? { by, dir: "desc" } : { by: "", dir: "asc" }));
  const [recap, setRecap] = useState(true); // récapitulatif TVA dans l'export, mémorisé dans ce navigateur
  useEffect(() => { setRecap(localStorage.getItem("export-declaration-recap") !== "0"); }, []);
  const [cols, setCols] = useState<ColPrefs>(DEFAULT_COLS);
  const [showCols, setShowCols] = useState(false);
  const { from, to } = periodRange(period.kind, period.year, period.index, period.from, period.to);
  // Session de pointage : son début est gardé dans ce navigateur, l'export ne reprend alors que les factures pointées depuis.
  const sessionKey = `session-pointage-${company.id}`;
  const [since, setSince] = useState("");
  useEffect(() => { setSince(localStorage.getItem(sessionKey) ?? ""); }, [sessionKey]);
  const startSession = async () => {
    // Heure du serveur (qui date le pointage) plutôt que celle de l'appareil
    const server = await fetch("/api/auth/me", { method: "HEAD" }).then((r) => r.headers.get("date")).catch(() => null);
    const t = new Date(server ? Date.parse(server) - 1000 : Date.now()).toISOString();
    localStorage.setItem(sessionKey, t); setSince(t); // le tableau reste tel quel : on pointe, l'export ne prend que la session
  };
  const endSession = () => { localStorage.removeItem(sessionKey); setSince(""); if (filter === "session") setFilter("pointees"); };
  const inSession = (r: Row) => !!since && r.checked && !!r.checkedAt && r.checkedAt >= since;
  const params = { companyId: company.id, from, to, filter: since || filter === "session" ? "toutes" : filter, since: since || undefined };
  // Toute la période est chargée une fois : filtres et pointage se font ensuite sans attendre le serveur.
  const { data, error, reload, setData } = useLoad(() => (from && to ? api<Declaration>("/declaration" + qs({ companyId: company.id, from, to })) : Promise.resolve(null)), [company.id, from, to]);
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

  const queue = useRef(new Map<string, Promise<unknown>>());
  // Pointage affiché tout de suite, enregistré en arrière-plan ; en cas d'échec, la page est rechargée depuis le serveur.
  const patchRows = (ids: string[], body: { checked?: boolean; note?: string }) => {
    setData((d) => d && { ...d, rows: d.rows.map((r) => !ids.includes(r.id) ? r : {
      ...r, ...body,
      ...(body.checked === undefined ? {} : body.checked
        ? { checkedAt: new Date().toISOString(), checkedByName: me.name, modifiedAfterCheck: false }
        : { checkedAt: null, checkedByName: "", modifiedAfterCheck: false }),
    }) });
    // Envois d'une même facture à la suite : deux clics rapides arrivent au serveur dans l'ordre
    for (const id of ids) {
      const next = (queue.current.get(id) ?? Promise.resolve()).then(() => api(`/invoices/${id}/reconciliation`, { method: "PUT", body }));
      queue.current.set(id, next.catch(() => {}));
      next.catch((e) => { act.setError((e as Error).message); reload(); });
    }
  };
  const reconcile = (id: string, body: { checked?: boolean; note?: string }) => patchRows([id], body);
  const checkBatch = (b: string) => patchRows(data!.rows.filter((r) => r.chequeBatch === b && !r.checked).map((r) => r.id), { checked: true });

  // Compteurs et remises recalculés ici pour suivre le pointage instantané
  const all = data?.rows ?? [];
  const remainingToCheck = all.filter((r) => !r.checked).length;
  const modifiedAfterCheck = all.filter((r) => r.modifiedAfterCheck).length;
  const chequeBatches = [...all.reduce((m, r) => {
    if (!r.chequeBatch) return m;
    const b = m.get(r.chequeBatch) ?? { chequeBatch: r.chequeBatch, count: 0, checked: 0, ttcCents: 0 };
    b.count++; b.checked += r.checked ? 1 : 0; b.ttcCents += r.ttcCents;
    return m.set(r.chequeBatch, b);
  }, new Map<string, Batch>()).values()];

  // Filtres d'affichage, tous dans le navigateur
  const needle = q.trim().toLowerCase();
  const rows = sortDeclarationRows(all.filter((r) =>
    (filter === "toutes" || (filter === "session" ? inSession(r) : (filter === "pointees") === r.checked)) &&
    (!needle || r.number.toLowerCase().includes(needle) || r.clientName.toLowerCase().includes(needle)) &&
    (!status || r.status === status) &&
    (!batch || (batch === "-" ? !r.chequeBatch : r.chequeBatch === batch))), sort.by, sort.dir);
  const narrowed = !!(needle || status || batch);
  const filtered = narrowed || filter !== "toutes";
  const shown = {
    htCents: rows.reduce((s, r) => s + r.htCents, 0), ttcCents: rows.reduce((s, r) => s + r.ttcCents, 0),
    vat: (rate: number) => rows.reduce((s, r) => s + (r.vatRateBp === rate ? r.vatCents : 0), 0),
  };

  // En-têtes cliquables : croissant, décroissant, puis ordre d'origine
  const th = (k: string, label: string, right = false, key = k, style?: React.CSSProperties) => (
    <th key={key} className={right ? "right" : ""} style={style} aria-sort={sort.by === k ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
      <button className="th-sort" onClick={() => sortBy(k)}>
        {label}{sort.by === k && (sort.dir === "asc" ? <ChevronUp size={14} strokeWidth={1.5} aria-hidden /> : <ChevronDown size={14} strokeWidth={1.5} aria-hidden />)}
      </button>
    </th>
  );
  const headers: Record<string, ReactNode> = {
    tick: th("tick", "Pointé", false, "tick", { width: 1 }), number: th("number", "Numéro"), date: th("date", "Date"), client: th("client", "Client"),
    ht: th("ht", "Total HT", true), tva: rates.map((r) => th("tva", `TVA ${formatRate(r)}`, true, "tva" + r)),
    ttc: th("ttc", "Total TTC", true), status: th("status", "Statut"), payment: th("payment", "Paiement"),
    batch: th("batch", "Remise"), checkedAt: th("checkedAt", "Pointage"), note: th("note", "Note (réf. opération)"),
  };
  const cell = (k: string, r: Row): ReactNode => {
    switch (k) {
      case "tick": return (
        <td key={k}>
          <button className="tick" aria-pressed={r.checked} disabled={!canWrite} onClick={() => reconcile(r.id, { checked: !r.checked })}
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
      {!first && <td colSpan={lead} style={{ whiteSpace: "nowrap" }}>{label}</td>}
      {visible.slice(first ? 0 : lead).map((k) =>
        k === "ht" ? <td key={k} className="right"><Money cents={t.htCents} /></td>
          : k === "tva" ? rates.map((rate) => <td key={"tva" + rate} className="right"><Money cents={t.vat(rate)} /></td>)
            : k === "ttc" ? <td key={k} className="right"><Money cents={t.ttcCents} label={cur} /></td>
              : <td key={k} />)}
    </tr>
    </>
  );

  // L'export reprend les colonnes affichées (dans leur ordre) et le tri du tableau
  const exportQs = qs({ ...params, cols: visible.join(","), recap: recap ? 1 : 0, sort: sort.by, dir: sort.dir });
  return (
    <>
      <div className="page-head">
        <h1>Déclaration</h1>
        <span className="muted small">{company.name}</span>
      </div>
      <div className="chips" role="tablist" aria-label="Pointage" style={{ marginBottom: 12 }}>
        {[["non_pointees", "À pointer", remainingToCheck], ["pointees", "Pointées", all.length - remainingToCheck], ["toutes", "Toutes", all.length],
          ...(since ? [["session", "Pointées pendant la session", all.filter(inSession).length]] : [])].map(([k, label, n]) => (
          <button key={k} role="tab" className="chip tab" aria-selected={filter === k} aria-pressed={filter === k} onClick={() => setFilter(k as string)}>
            {label} <span className="muted">{data ? n : ""}</span>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <PeriodPicker value={period} onChange={setPeriod} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut">
          <option value="">Tous statuts</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Remise de chèques">
          <option value="">Toutes remises</option><option value="-">Sans remise</option>
          {data?.chequeBatches.map((b) => <option key={b.chequeBatch} value={b.chequeBatch}>Remise {b.chequeBatch}</option>)}
        </select>
        <input type="search" placeholder="Numéro ou client" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Numéro ou client" />
        {narrowed && <button className="btn-ghost" onClick={() => { setStatus(""); setBatch(""); setQ(""); }}><X size={14} strokeWidth={1.5} aria-hidden />Effacer les filtres</button>}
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
        <label className="check" title="Les colonnes exportées sont celles affichées (bouton « Colonnes »)">
          <input type="checkbox" checked={recap} onChange={(e) => { setRecap(e.target.checked); localStorage.setItem("export-declaration-recap", e.target.checked ? "1" : "0"); }} /> Récapitulatif TVA dans l'export
        </label>
        <a className="btn-secondary" href={"/api/exports/declaration.xlsx" + exportQs}>Excel</a>
        <a className="btn-secondary" href={"/api/exports/declaration.pdf" + exportQs} target="_blank" rel="noreferrer">PDF</a>
      </div>
      <ErrorBox error={error || act.error} />
      {data && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <span className={"badge " + (remainingToCheck ? "no" : "ok")}>Reste à pointer : {remainingToCheck} / {data.totals.count}</span>
            {canWrite && (since ? (
              <>
                <span className="badge ok" title="L'export Excel ou PDF ne reprend que les factures pointées pendant la session">
                  Session de pointage depuis {frDateTime(since)} : {all.filter(inSession).length} pointée(s), seules exportées
                </span>
                <button className="btn-ghost small" onClick={endSession}>Terminer la session</button>
              </>
            ) : (
              <button className="btn-ghost small" onClick={startSession} title="Pour exporter ensuite seulement les factures que vous allez pointer">Démarrer une session de pointage</button>
            ))}
            {modifiedAfterCheck > 0 && <span className="badge alert">{modifiedAfterCheck} facture(s) modifiée(s) après pointage : à revérifier</span>}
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
              <h2>Remises de chèques</h2>
              {chequeBatches.length === 0 ? (
                <p className="muted small">Aucune remise sur la période. Indiquez la remise dans la facture (paiement par chèque) : les chèques déposés ensemble sont totalisés ici, comme sur le relevé.</p>
              ) : (
                <table>
                  <thead><tr><th>Remise</th><th className="right">Chèques</th><th className="right">Total TTC</th><th>Pointage</th></tr></thead>
                  <tbody>
                    {chequeBatches.map((b) => (
                      <tr key={b.chequeBatch}>
                        <td><button className="chip" onClick={() => setBatch(b.chequeBatch)} title="Afficher ses factures">{b.chequeBatch}</button></td>
                        <td className="right">{b.count}</td>
                        <td className="right"><strong><Money cents={b.ttcCents} label={cur} /></strong></td>
                        <td>{b.checked === b.count ? <span className="badge ok">Pointée</span>
                          : <button className="btn-ghost small" disabled={!canWrite} onClick={() => checkBatch(b.chequeBatch)}
                            title="Le total est sur le relevé : pointer tous ses chèques">Pointer la remise{b.checked ? ` (${b.checked}/${b.count})` : ""}</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <Expenses expenses={data.expenses} companyId={company.id} cur={cur} canWrite={canWrite} defaultDate={to <= today() ? to : today()}
            onChange={(expenses) => setData((d) => d && { ...d, expenses })} />
        </>
      )}
    </>
  );
}

/** Dépenses de l'entreprise relevées sur le relevé, saisies à la main. */
function Expenses({ expenses, companyId, cur, canWrite, defaultDate, onChange }: {
  expenses: Expense[]; companyId: string; cur: string; canWrite: boolean; defaultDate: string; onChange: (expenses: Expense[]) => void;
}) {
  const totalCents = expenses.reduce((s, e) => s + e.amountCents, 0);
  const sorted = (l: Expense[]) => [...l].sort((a, b) => a.date.localeCompare(b.date));
  const act = useAction();
  const blank = { date: defaultDate, label: "", amount: "", note: "" };
  const [draft, setDraft] = useState(blank);
  useEffect(() => setDraft((d) => ({ ...d, date: defaultDate })), [defaultDate]);

  const save = (e: Expense, p: Partial<{ date: string; label: string; amount: string; note: string }>) => act.run(async () => {
    const amountCents = p.amount === undefined ? e.amountCents : parseCents(p.amount);
    if (amountCents === null) throw new Error("Montant invalide.");
    const saved = await api<Expense>(`/expenses/${e.id}`, { method: "PUT", body: { date: p.date ?? e.date.slice(0, 10), label: p.label ?? e.label, amountCents, note: p.note ?? e.note } });
    onChange(sorted(expenses.map((x) => (x.id === e.id ? saved : x))));
  });
  const add = () => act.run(async () => {
    const amountCents = parseCents(draft.amount);
    if (!draft.label.trim()) throw new Error("Le nom du fournisseur est obligatoire.");
    if (amountCents === null) throw new Error("Montant invalide.");
    const saved = await api<Expense>("/expenses", { body: { companyId, date: draft.date, label: draft.label, amountCents, note: draft.note } });
    setDraft({ ...blank, date: draft.date });
    onChange(sorted([...expenses, saved]));
  });
  const remove = (e: Expense) => act.run(async () => { await api(`/expenses/${e.id}`, { method: "DELETE" }); onChange(expenses.filter((x) => x.id !== e.id)); });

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
