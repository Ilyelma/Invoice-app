"use client";
import Link from "next/link";
import { useState } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, MONTHS, Money, frDate, useLoad } from "@/client/ui";
import { STATUS_LABEL, type Status } from "@/client/types";

type Totals = { count: number; htCents: number; vatCents: number; ttcCents: number; paid: { count: number; ttcCents: number }; unpaid: { count: number; ttcCents: number } };
type Row = { id: string; number: string; issueDate: string; clientName: string; totalTtcCents: number; status: Status };
type Dashboard = { current: Totals; previous: Totals; topClients: { clientName: string; count: number; ttcCents: number }[]; latest: Row[]; unpaid: Row[] };

// Dates locales (le serveur Netlify est en UTC) au format AAAA-MM-JJ
const iso = (d: Date) => d.toLocaleDateString("sv-SE");
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Semaine du lundi au dimanche, ou mois civil ; `offset` recule (-1) ou avance (+1) d'une période. */
function range(kind: "semaine" | "mois", offset: number) {
  const now = new Date();
  if (kind === "mois") {
    const from = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 0) };
  }
  const monday = addDays(now, -((now.getDay() + 6) % 7) + 7 * offset);
  return { from: monday, to: addDays(monday, 6) };
}

export default function DashboardPage() {
  const { company } = useSession();
  const [kind, setKind] = useState<"semaine" | "mois">("mois");
  const [offset, setOffset] = useState(0);
  const cur = range(kind, offset), prev = range(kind, offset - 1);
  const params = { companyId: company.id, from: iso(cur.from), to: iso(cur.to), prevFrom: iso(prev.from), prevTo: iso(prev.to) };
  const { data, error } = useLoad(() => api<Dashboard>("/dashboard" + qs(params)), [company.id, params.from, params.to]);
  const label = kind === "mois" ? `${MONTHS[cur.from.getMonth()]} ${cur.from.getFullYear()}` : `Semaine du ${frDate(iso(cur.from))} au ${frDate(iso(cur.to))}`;
  const unit = company.currencyLabel;

  const delta = (now: number, before: number) => {
    if (!before) return now ? "nouveau sur la période" : "—";
    const pct = Math.round(((now - before) / before) * 100);
    return `${pct >= 0 ? "+" : ""}${pct} % vs ${kind === "mois" ? "mois" : "semaine"} précédent${kind === "mois" ? "" : "e"}`;
  };

  return (
    <>
      <div className="page-head">
        <h1>Tableau de bord</h1>
        <div className="spacer" />
        <select value={kind} onChange={(e) => { setKind(e.target.value as "semaine" | "mois"); setOffset(0); }} aria-label="Période">
          <option value="semaine">Semaine</option><option value="mois">Mois</option>
        </select>
        <button className="btn-secondary" onClick={() => setOffset(offset - 1)} aria-label="Période précédente">‹</button>
        <strong style={{ minWidth: 200, textAlign: "center" }}>{label}</strong>
        <button className="btn-secondary" onClick={() => setOffset(offset + 1)} disabled={offset >= 0} aria-label="Période suivante">›</button>
      </div>
      <ErrorBox error={error} />
      {data && (
        <>
          <div className="tiles">
            <div className="tile"><div className="label">Chiffre d'affaires TTC</div><div className="value"><Money cents={data.current.ttcCents} label={unit} /></div><div className="delta">{delta(data.current.ttcCents, data.previous.ttcCents)}</div></div>
            <div className="tile"><div className="label">Total HT</div><div className="value"><Money cents={data.current.htCents} /></div><div className="delta">TVA collectée : <Money cents={data.current.vatCents} /></div></div>
            <div className="tile"><div className="label">Factures émises</div><div className="value">{data.current.count}</div><div className="delta">{delta(data.current.count, data.previous.count)}</div></div>
            <div className="tile"><div className="label">Payées</div><div className="value" style={{ color: "var(--ok)" }}><Money cents={data.current.paid.ttcCents} /></div><div className="delta">{data.current.paid.count} facture(s)</div></div>
            <div className="tile"><div className="label">Non payées</div><div className="value" style={{ color: data.current.unpaid.count ? "var(--warn)" : undefined }}><Money cents={data.current.unpaid.ttcCents} /></div><div className="delta">{data.current.unpaid.count} facture(s) sur la période</div></div>
          </div>

          <div className="cols-2">
            <section className="card">
              <h2>Dernières factures de la période</h2>
              <InvoiceRows rows={data.latest} empty="Aucune facture sur la période." />
              <Link className="btn-ghost" href="/factures">Toutes les factures →</Link>
            </section>
            <section className="card">
              <h2>Factures non payées (toutes périodes)</h2>
              <InvoiceRows rows={data.unpaid} empty="Aucune facture impayée." />
            </section>
            <section className="card">
              <h2>Meilleurs clients de la période</h2>
              <table>
                <thead><tr><th>Client</th><th className="right">Factures</th><th className="right">Total TTC</th></tr></thead>
                <tbody>
                  {data.topClients.map((c) => <tr key={c.clientName}><td>{c.clientName}</td><td className="right">{c.count}</td><td className="right"><Money cents={c.ttcCents} /></td></tr>)}
                  {!data.topClients.length && <tr><td colSpan={3} className="muted">—</td></tr>}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}
    </>
  );
}

function InvoiceRows({ rows, empty }: { rows: Row[]; empty: string }) {
  return (
    <table>
      <tbody>
        {rows.map((i) => (
          <tr key={i.id}>
            <td><Link href={`/factures/${i.id}`}>{i.number}</Link><div className="small muted">{frDate(i.issueDate)}</div></td><td>{i.clientName}</td>
            <td className="right"><Money cents={i.totalTtcCents} />
              <div className="small" style={{ color: i.status === "PAYEE" ? "var(--ok)" : "var(--warn)" }}>{STATUS_LABEL[i.status]}</div></td>
          </tr>
        ))}
        {!rows.length && <tr><td className="muted">{empty}</td></tr>}
      </tbody>
    </table>
  );
}
