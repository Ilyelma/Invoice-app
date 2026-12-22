"use client";
import { ArrowRight, SlidersHorizontal, BadgeCheck, ChevronLeft, ChevronRight, Clock, FileText, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, MONTHS, Money, frDate, useLoad } from "@/client/ui";
import { STATUS_LABEL, type Status } from "@/client/types";
import { formatCents } from "@/lib/money";

type Totals = { count: number; htCents: number; vatCents: number; ttcCents: number; paid: { count: number; ttcCents: number }; unpaid: { count: number; ttcCents: number } };
type Row = { id: string; number: string; issueDate: string; clientName: string; totalTtcCents: number; status: Status };
type Day = { date: string; count: number; ttcCents: number };
type Dashboard = { current: Totals; previous: Totals; topClients: { clientName: string; count: number; ttcCents: number }[]; latest: Row[]; unpaid: Row[]; daily: Day[] };

// Dates locales (le serveur Netlify est en UTC) au format AAAA-MM-JJ
const iso = (d: Date) => d.toLocaleDateString("sv-SE");
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Blocs masquables, mémorisés dans ce navigateur (comme les colonnes de la liste des factures)
const BLOCKS = [
  { key: "ca", label: "Chiffre d'affaires TTC" }, { key: "count", label: "Factures émises" },
  { key: "paid", label: "Payées" }, { key: "unpaid", label: "Non payées" },
  { key: "chart", label: "TTC facturé par jour" }, { key: "unpaidList", label: "Non payées, toutes périodes" },
  { key: "latest", label: "Dernières factures" }, { key: "top", label: "Meilleurs clients" },
];
const PREFS_KEY = "dashboard-prefs";
type Prefs = { hidden: string[]; kind: "semaine" | "mois" };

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
  const [prefs, setPrefs] = useState<Prefs>({ hidden: [], kind: "mois" });
  const [showPrefs, setShowPrefs] = useState(false);
  useEffect(() => {
    try { const p = localStorage.getItem(PREFS_KEY); if (p) { const v = { ...prefs, ...JSON.parse(p) }; setPrefs(v); setKind(v.kind); } } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const savePrefs = (p: Prefs) => { setPrefs(p); localStorage.setItem(PREFS_KEY, JSON.stringify(p)); };
  const toggle = (k: string) => savePrefs({ ...prefs, hidden: prefs.hidden.includes(k) ? prefs.hidden.filter((x) => x !== k) : [...prefs.hidden, k] });
  const show = (k: string) => !prefs.hidden.includes(k);
  const tiles = ["ca", "count", "paid", "unpaid"].filter(show).length;
  const row1 = ["chart", "unpaidList"].filter(show).length, row2 = ["latest", "top"].filter(show).length;
  const cur = range(kind, offset), prev = range(kind, offset - 1);
  const params = { companyId: company.id, from: iso(cur.from), to: iso(cur.to), prevFrom: iso(prev.from), prevTo: iso(prev.to) };
  const { data, error } = useLoad(() => api<Dashboard>("/dashboard" + qs(params)), [company.id, params.from, params.to], `tableau:${company.id}:${params.from}:${params.to}`);
  const label = kind === "mois" ? `${MONTHS[cur.from.getMonth()]} ${cur.from.getFullYear()}` : `Semaine du ${frDate(iso(cur.from))}`;
  const unit = company.currencyLabel;
  const prevName = kind === "mois" ? "le mois précédent" : "la semaine précédente";

  const delta = (now: number, before: number, money = true) => {
    if (!before) return now ? `Aucune facture ${prevName}` : "—";
    const diff = now - before;
    if (!money) return `${diff >= 0 ? "+" : ""}${diff} vs ${prevName}`;
    const pct = Math.round((diff / before) * 100);
    return `${pct >= 0 ? "+" : ""}${pct} % vs ${prevName}`;
  };

  return (
    <>
      <div className="page-head">
        <h1>{label}</h1>
        <div className="spacer" />
        <select value={kind} onChange={(e) => { setKind(e.target.value as "semaine" | "mois"); setOffset(0); }} aria-label="Période">
          <option value="semaine">Semaine</option><option value="mois">Mois</option>
        </select>
        <button className="btn-secondary" style={{ padding: 0, width: 36 }} onClick={() => setOffset(offset - 1)} aria-label="Période précédente"><ChevronLeft size={16} strokeWidth={1.5} aria-hidden /></button>
        <button className="btn-secondary" style={{ padding: 0, width: 36 }} onClick={() => setOffset(offset + 1)} disabled={offset >= 0} aria-label="Période suivante"><ChevronRight size={16} strokeWidth={1.5} aria-hidden /></button>
        <div className="combo">
          <button className="btn-secondary" onClick={() => setShowPrefs(!showPrefs)} aria-expanded={showPrefs}><SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden />Personnaliser</button>
          {showPrefs && (
            <div className="combo-list" style={{ minWidth: 260, right: 0, left: "auto", padding: 8, maxHeight: "none" }} onMouseLeave={() => setShowPrefs(false)}>
              <div className="small muted" style={{ padding: "4px 8px" }}>Blocs affichés</div>
              {BLOCKS.map((b) => (
                <label key={b.key} className="check" style={{ padding: "4px 8px" }}>
                  <input type="checkbox" checked={show(b.key)} onChange={() => toggle(b.key)} /> {b.label}
                </label>
              ))}
              <label className="check" style={{ padding: "8px 8px 4px" }}>
                Période par défaut
                <select value={prefs.kind} onChange={(e) => { const k = e.target.value as Prefs["kind"]; savePrefs({ ...prefs, kind: k }); setKind(k); setOffset(0); }}>
                  <option value="semaine">Semaine</option><option value="mois">Mois</option>
                </select>
              </label>
            </div>
          )}
        </div>
      </div>
      <ErrorBox error={error} />
      {data && (
        <>
          {tiles > 0 && <div className="tiles" data-n={tiles}>
            {show("ca") && <div className="tile" data-k="ca">
              <div className="tile-icon" aria-hidden><TrendingUp size={18} strokeWidth={2} /></div>
              <div className="label">Chiffre d'affaires TTC</div>
              <div className="value">{formatCents(data.current.ttcCents)} <span className="muted" style={{ fontSize: 16 }}>{unit}</span></div>
              <div className="delta">{delta(data.current.ttcCents, data.previous.ttcCents)}</div>
              <div className="delta">HT <span className="num">{formatCents(data.current.htCents)}</span> · TVA <span className="num">{formatCents(data.current.vatCents)}</span></div>
            </div>}
            {show("count") && <div className="tile" data-k="count"><div className="tile-icon" aria-hidden><FileText size={18} strokeWidth={2} /></div><div className="label">Factures émises</div><div className="value">{data.current.count}</div><div className="delta">{delta(data.current.count, data.previous.count, false)}</div></div>}
            {show("paid") && <div className="tile" data-k="paid"><div className="tile-icon" aria-hidden><BadgeCheck size={18} strokeWidth={2} /></div><div className="label">Payées</div><div className="value">{formatCents(data.current.paid.ttcCents)}</div><div className="delta">{data.current.paid.count} facture(s)</div></div>}
            {show("unpaid") && <div className="tile" data-k="unpaid"><div className="tile-icon" aria-hidden><Clock size={18} strokeWidth={2} /></div><div className="label">Non payées</div><div className="value" style={{ color: data.current.unpaid.count ? "var(--warn)" : undefined }}>{formatCents(data.current.unpaid.ttcCents)}</div><div className="delta">{data.current.unpaid.count} facture(s) sur la période</div></div>}
          </div>}

          {row1 > 0 && <div className={`cols-2${row1 === 1 ? " single" : ""}`} style={{ marginBottom: 16 }}>
            {show("chart") && <section className="card">
              <h2>TTC facturé par jour</h2>
              <DailyChart from={cur.from} to={cur.to} days={data.daily} unit={unit} />
            </section>}
            {show("unpaidList") && <section className="card">
              <h2>Non payées, toutes périodes</h2>
              <InvoiceRows rows={data.unpaid} empty="Aucune facture impayée" />
            </section>}
          </div>}

          {row2 > 0 && <div className={`cols-2${row2 === 1 ? " single" : ""}`}>
            {show("latest") && <section className="card">
              <div className="row" style={{ marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Dernières factures</h2>
                <div className="spacer" />
                <Link className="btn-ghost" href="/factures">Toutes les factures <ArrowRight size={16} strokeWidth={1.5} aria-hidden /></Link>
              </div>
              <InvoiceRows rows={data.latest} empty="Aucune facture sur la période" />
            </section>}
            {show("top") && <section className="card">
              <h2>Meilleurs clients</h2>
              <TopClients rows={data.topClients} />
            </section>}
          </div>}
        </>
      )}
    </>
  );
}

/** Barres fines par jour, neutres ; le jour en cours porte la couleur de l'entreprise. */
function DailyChart({ from, to, days, unit }: { from: Date; to: Date; days: Day[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const series: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) series.push(byDate.get(iso(d)) ?? { date: iso(d), count: 0, ttcCents: 0 });
  const today = iso(new Date());
  // Au moins 1,00 : l'échelle (et sa moitié, affichée en graduation) reste en centimes entiers, même sans facture.
  const max = Math.max(...series.map((d) => d.ttcCents), 100);
  const top = niceStep(max); // 1, 2 ou 5 × 10ⁿ juste au-dessus du maximum
  const W = 720, H = 200, left = 64, bottom = 24, plotW = W - left, plotH = H - bottom - 8;
  const slot = plotW / series.length, barW = Math.max(4, Math.min(24, slot - 4));
  const y = (v: number) => 8 + plotH - (v / top) * plotH;
  const ticks = [0, top / 2, top];
  const showLabel = (i: number) => series.length <= 7 || i === 0 || (i + 1) % 5 === 0 || i === series.length - 1;
  const h = hover !== null ? series[hover] : null;

  return (
    <div style={{ overflowX: "auto" }}><div style={{ position: "relative", minWidth: 560 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`TTC par jour, maximum ${formatCents(max)} ${unit}`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W} y1={y(t)} y2={y(t)} style={{ stroke: "var(--line)" }} />
            <text x={left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" style={{ fill: "var(--faint)" }} fontFamily="var(--font-sans)">{formatCents(t).replace(/,00$/, "")}</text>
          </g>
        ))}
        {series.map((d, i) => {
          const x = left + i * slot + (slot - barW) / 2;
          const hgt = d.ttcCents ? Math.max(2, y(0) - y(d.ttcCents)) : 0;
          const isToday = d.date === today;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)}>
              <rect x={left + i * slot} y={0} width={slot} height={H} fill="transparent" />
              {hgt > 0 && (
                <path d={roundedTop(x, y(0) - hgt, barW, hgt, Math.min(4, barW / 2))}
                  fill={isToday ? "#00e096" : hover === i ? "#4b4dd8" : "#5d5fef"} />
              )}
              {showLabel(i) && (
                <text x={x + barW / 2} y={H - 6} textAnchor="middle" fontSize="11" style={{ fill: isToday ? "var(--text)" : "var(--faint)" }} fontFamily="var(--font-sans)">
                  {series.length <= 7 ? ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"][i] : Number(d.date.slice(8))}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {h && (
        <div style={{ position: "absolute", top: 0, left: `${((left + hover! * slot + slot / 2) / W) * 100}%`, transform: "translateX(-50%)",
          background: "var(--ink)", color: "#fff", borderRadius: 6, padding: "4px 8px", fontSize: 12, lineHeight: "16px", pointerEvents: "none", whiteSpace: "nowrap" }}>
          {frDate(h.date)} · <span className="num">{formatCents(h.ttcCents)} {unit}</span> · {h.count} fact.
        </div>
      )}
    </div></div>
  );
}

const niceStep = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  return ([1, 2, 5, 10].find((m) => m * p >= v) ?? 10) * p;
};

/** Barre ancrée à la base, coins arrondis seulement en haut. */
function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

const BAR_COLORS = ["#0095ff", "#00e096", "#884dff", "#ff8f0d", "#fa5a7d"];

function TopClients({ rows }: { rows: { clientName: string; count: number; ttcCents: number }[] }) {
  const max = Math.max(...rows.map((r) => r.ttcCents), 1);
  if (!rows.length) return <p className="muted">—</p>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {rows.map((c, n) => (
        <div key={c.clientName}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
            <span>{c.clientName}</span><span className="num">{formatCents(c.ttcCents)}</span>
          </div>
          <div style={{ height: 6, background: "var(--sunken)", borderRadius: 3, marginTop: 6 }}>
            <div style={{ width: `${(c.ttcCents / max) * 100}%`, height: 6, background: BAR_COLORS[n % BAR_COLORS.length], borderRadius: 3 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function InvoiceRows({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  return (
    <table>
      <tbody>
        {rows.map((i) => (
          <tr key={i.id}>
            <td style={{ paddingLeft: 0 }}><Link href={`/factures/${i.id}`} className="num">{i.number}</Link><div className="small muted">{frDate(i.issueDate)}</div></td>
            <td>{i.clientName}</td>
            <td className="right" style={{ paddingRight: 0 }}><Money cents={i.totalTtcCents} />
              <div className="small" style={{ color: i.status === "PAYEE" ? "var(--ok)" : "var(--warn)" }}>{STATUS_LABEL[i.status]}</div></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
