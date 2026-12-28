"use client";
import { ArrowDown, ArrowUp, LayoutGrid, Plus, X } from "lucide-react";
// Formulaire de création / modification de facture.
// Raccourcis : Ctrl+K recherche produit · Alt+N ligne libre · Ctrl+Entrée enregistrer.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, qs } from "./api";
import { useSession } from "./session";
import { Combo } from "./combo";
import { ClientModal } from "./client-form";
import { ErrorBox, Money, today, useAction } from "./ui";
import { PAYMENT_METHODS, STATUS_LABEL, type Client, type Invoice, type Product, type Status } from "./types";
import { formatCents, formatQuantity, formatRate, htFromTtc, invoiceTotals, lineTtcCents, parseCents, parseQuantityMilli } from "@/lib/money";
import { CategoryGrid } from "./category-grid";
import { refreshList, searchList } from "./lists";

type LineDraft = { key: number; productId: string | null; reference: string; designation: string; unit: string; qty: string; price: string /* PU TTC saisi */; vatRateBp: number };
type Numbering = { suggestion: string; free: string[]; startValue: number; lastValue: number };

let keySeq = 0;
export const LOT_TO_INVOICE = "lot-vers-facture"; // lignes envoyées par la page Calcul de lot, lues une fois
// Date locale (AAAA-MM-JJ) d'il y a n jours, pour saisir une facture de la semaine passée.
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString("sv-SE"); };
const plain = (cents: number) => formatCents(cents).replace(/\u202f/g, "");

export function InvoiceForm({ invoice }: { invoice?: Invoice }) {
  const router = useRouter();
  const { company: activeCompany, companies, taxRates } = useSession();
  const editing = !!invoice;
  const company = companies.find((c) => c.id === (invoice?.companyId ?? activeCompany.id)) ?? activeCompany;
  const defaultRate = taxRates.find((t) => t.isDefault)?.rateBp ?? 2000;

  const [clientId, setClientId] = useState(invoice?.clientId ?? "");
  const [clientLabel, setClientLabel] = useState(invoice ? `${invoice.clientSnapshot.code} · ${invoice.clientName}` : "");
  const [issueDate, setIssueDate] = useState(invoice?.issueDate.slice(0, 10) ?? today());
  const [number, setNumber] = useState(invoice?.number ?? "");
  const [numberTouched, setNumberTouched] = useState(editing);
  const [status, setStatus] = useState<Status>(invoice?.status ?? "PAYEE");
  const [paymentMethod, setPaymentMethod] = useState(invoice?.paymentMethod ?? "Virement");
  const [chequeBatch, setChequeBatch] = useState(invoice?.chequeBatch ?? "");
  const [batches, setBatches] = useState<string[]>([]);
  const [notes, setNotes] = useState(invoice?.notes ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() => (invoice?.lines ?? []).map((l) => ({
    key: ++keySeq, productId: l.productId, reference: l.reference, designation: l.designation, unit: l.unit,
    qty: formatQuantity(l.quantityMilli, 6), price: plain(l.unitPriceTtcCents), vatRateBp: l.vatRateBp,
  })));
  const [numbering, setNumbering] = useState<Numbering | null>(null);
  const [taken, setTaken] = useState(false);
  const [newClient, setNewClient] = useState(false);
  const [grid, setGrid] = useState(false);
  const act = useAction();
  const productInput = useRef<HTMLInputElement>(null);
  const year = Number(issueDate.slice(0, 4)) || new Date().getFullYear();

  // Lignes venues du calcul de lot : ajoutées à une nouvelle facture, puis oubliées.
  useEffect(() => {
    const raw = !invoice && sessionStorage.getItem(LOT_TO_INVOICE);
    if (!raw) return;
    sessionStorage.removeItem(LOT_TO_INVOICE);
    try { setLines((ls) => [...ls, ...(JSON.parse(raw) as Omit<LineDraft, "key">[]).map((l) => ({ ...l, key: ++keySeq }))]); } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Listes clients / produits chargées dès l'ouverture (puis rafraîchies en fond)
  useEffect(() => { refreshList("/clients").catch(() => {}); refreshList("/products").catch(() => {}); }, []);

  useEffect(() => { api<string[]>(`/companies/${company.id}/cheque-batches`).then(setBatches).catch(() => {}); }, [company.id]);

  // Numéros libres et suggestion pour l'année de la facture
  useEffect(() => {
    api<Numbering>(`/companies/${company.id}/numbering` + qs({ year })).then((n) => {
      setNumbering(n);
      if (!numberTouched) setNumber(n.suggestion);
    }).catch(() => {});
  }, [company.id, year]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vérification en temps réel que le numéro est libre
  useEffect(() => {
    if (!number.trim()) return setTaken(false);
    const t = setTimeout(() => {
      api<{ taken: boolean }>(`/companies/${company.id}/numbers/check` + qs({ number: number.trim(), exclude: invoice?.id }))
        .then((r) => setTaken(r.taken)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [number, company.id, invoice?.id]);

  // Lignes analysées + totaux en direct (entiers uniquement)
  const parsed = useMemo(() => lines.map((l) => ({ ...l, quantityMilli: parseQuantityMilli(l.qty), unitPriceTtcCents: parseCents(l.price) })), [lines]);
  const rates = [...new Set(lines.map((l) => l.vatRateBp))];
  const invalidLine = parsed.findIndex((l) => (!l.designation.trim() && !l.reference.trim()) || !l.quantityMilli || l.unitPriceTtcCents === null);
  const valid = parsed.filter((l) => l.quantityMilli && l.unitPriceTtcCents !== null) as (LineDraft & { quantityMilli: number; unitPriceTtcCents: number })[];
  const totals = invoiceTotals(valid, rates.length === 1 ? rates[0] : 0);

  const problems = [
    !clientId && !editing && "Choisissez un client.",
    !number.trim() && "Le numéro est obligatoire.",
    taken && `Le numéro ${number} est déjà attribué dans ${company.name}.`,
    !lines.length && "Ajoutez au moins une ligne.",
    invalidLine >= 0 && `Ligne ${invalidLine + 1} : référence ou désignation, quantité (> 0) et prix TTC valides sont obligatoires.`,
    rates.length > 1 && `Une facture ne peut avoir qu'un seul taux de TVA (ici : ${rates.map(formatRate).join(" et ")}).`,
  ].filter(Boolean) as string[];

  const addProduct = (p: Product) => setLines((ls) => [...ls, {
    key: ++keySeq, productId: p.id, reference: p.reference, designation: p.designation, unit: p.unit,
    qty: "1", price: plain(p.unitPriceTtcCents), vatRateBp: p.vatRateBp,
  }]);
  const addFreeLine = () => {
    setLines((ls) => [...ls, { key: ++keySeq, productId: null, reference: "", designation: "", unit: "", qty: "1", price: "", vatRateBp: ls[0]?.vatRateBp ?? defaultRate }]);
    setTimeout(() => document.querySelector<HTMLInputElement>(".lines-table tbody tr:last-child .designation")?.focus(), 0);
  };
  const setLine = (key: number, p: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const move = (i: number, d: number) => setLines((ls) => { const c = [...ls]; [c[i], c[i + d]] = [c[i + d], c[i]]; return c; });

  const save = () => act.run(async () => {
    if (problems.length) throw new Error(problems[0]);
    const body = {
      companyId: company.id, clientId, issueDate, number: number.trim(), status, paymentMethod, chequeBatch, notes,
      lines: valid.map((l) => ({ productId: l.productId, reference: l.reference, designation: l.designation, unit: l.unit,
        quantityMilli: l.quantityMilli, unitPriceTtcCents: l.unitPriceTtcCents, vatRateBp: l.vatRateBp })),
    };
    const saved = await api<Invoice>(editing ? `/invoices/${invoice!.id}` : "/invoices", { method: editing ? "PUT" : "POST", body });
    router.push(`/factures/${saved.id}`);
  });

  // Raccourcis clavier
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); productInput.current?.focus(); }
      else if (e.altKey && e.key.toLowerCase() === "n") { e.preventDefault(); addFreeLine(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); saveRef.current(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeRates = taxRates.filter((t) => t.active || rates.includes(t.rateBp));

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="card">
        <div className="grid">
          <label>Entreprise émettrice
            <input value={company.name} disabled title={editing ? "Une facture ne change pas d'entreprise" : "Changez l'entreprise active dans le menu"} />
          </label>
          <div className="span-2" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="small" style={{ fontWeight: 500, color: "var(--text-2)" }}>Client *</span>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <div style={{ flex: 1 }}>
                <Combo<Client> ariaLabel="Client" placeholder="Rechercher un client…" initialText={clientLabel}
                  search={(q) => searchList<Client>("/clients", q, (c) => `${c.name} ${c.code}`)}
                  render={(c) => <><span>{c.name}</span><span className="muted small">{c.code} {c.city}</span></>}
                  onPick={(c) => { setClientId(c.id); setClientLabel(`${c.code} · ${c.name}`); }} />
              </div>
              <button type="button" className="btn-secondary" onClick={() => setNewClient(true)} title="Créer un client" aria-label="Créer un client"><Plus size={16} strokeWidth={1.5} aria-hidden /></button>
            </div>
            {editing && !invoice!.clientId && !clientId && <span className="small muted">Client supprimé depuis : ses coordonnées figées sont conservées.</span>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label>Date *<input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required /></label>
            <div className="chips">
              {[0, 3, 7].map((d) => (
                <button type="button" key={d} className="chip" aria-pressed={issueDate === daysAgo(d)} onClick={() => setIssueDate(daysAgo(d))}>
                  {d ? `-${d} j` : "Aujourd'hui"}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="num">Numéro *</label>
            <input id="num" value={number} aria-invalid={taken} onChange={(e) => { setNumber(e.target.value); setNumberTouched(true); }} />
            {taken ? <span className="field-msg bad">Numéro déjà attribué : choisissez-en un autre.</span>
              : number && <span className="field-msg good">Numéro disponible</span>}
          </div>
          <label>Mode de paiement
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              {/* Une ancienne facture garde son mode d'origine s'il n'est plus proposé */}
              {[...PAYMENT_METHODS, ...(PAYMENT_METHODS.includes(paymentMethod) ? [] : [paymentMethod])].map((m) => <option key={m} value={m}>{m || "—"}</option>)}
            </select>
          </label>
          {(/ch[eè]que/i.test(paymentMethod) || chequeBatch) && (
            <label title="Même nom pour tous les chèques déposés ensemble : la déclaration affiche leur total, comme le relevé">Remise de chèques
              <input list="cheque-batches" value={chequeBatch} onChange={(e) => setChequeBatch(e.target.value)} placeholder="ex. R1, Remise 12/12" />
              <datalist id="cheque-batches">{batches.map((b) => <option key={b} value={b} />)}</datalist>
            </label>
          )}
          <label>Statut
            <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        {numbering && numbering.free.length > 0 && (
          <div className="row" style={{ marginTop: 12 }}>
            <span className="small muted">Numéros libres {year} :</span>
            <div className="chips">
              {numbering.free.slice(0, 30).map((n) => (
                <button type="button" key={n} className="chip" onClick={() => { setNumber(n); setNumberTouched(true); }}>{n}</button>
              ))}
              {numbering.free.length > 30 && <span className="small muted">… et {numbering.free.length - 30} autres</span>}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <Combo<Product> ariaLabel="Ajouter un produit" inputRef={productInput} clearOnPick placeholder="Ajouter un produit : tapez sa référence ou sa désignation… (Ctrl+K)"
              search={(q) => searchList<Product>("/products", q, (p) => `${p.designation} ${p.reference}`)}
              render={(p) => <><span>{p.reference}{p.designation && " · " + p.designation}</span><span className="muted small num"><strong>{formatCents(p.unitPriceTtcCents)} TTC</strong> · {formatCents(htFromTtc(p.unitPriceTtcCents, p.vatRateBp))} HT · {formatRate(p.vatRateBp)}</span></>}
              onPick={addProduct} />
          </div>
          <button type="button" className="btn-secondary" onClick={addFreeLine}><Plus size={16} strokeWidth={1.5} aria-hidden />Ligne libre <kbd>Alt</kbd><kbd>N</kbd></button>
          <button type="button" className="btn-secondary" onClick={() => setGrid(true)} title="Remplir les quantités de nombreux produits d'un coup"><LayoutGrid size={16} strokeWidth={1.5} aria-hidden />Saisie par catégorie</button>
        </div>
        <div className="table-wrap">
          <table className="lines-table">
            <thead><tr><th style={{ width: 90 }}>Réf.</th><th>Désignation</th><th style={{ width: 80 }}>Qté</th><th style={{ width: 120 }}>PU TTC</th><th style={{ width: 90 }}>TVA</th><th className="right" style={{ width: 110 }}>PU HT</th><th className="right" style={{ width: 120 }}>Total TTC</th><th style={{ width: 90 }} /></tr></thead>
            <tbody>
              {parsed.map((l, i) => (
                <tr key={l.key}>
                  <td data-label="Réf."><input value={l.reference} onChange={(e) => setLine(l.key, { reference: e.target.value })} aria-label="Référence" /></td>
                  <td data-label="Désignation" className="cell-designation"><input className="designation" value={l.designation} onChange={(e) => setLine(l.key, { designation: e.target.value })} aria-label="Désignation" aria-invalid={!l.designation.trim()} /></td>
                  <td data-label="Qté"><input inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} aria-label="Quantité" aria-invalid={!l.quantityMilli} /></td>
                  <td data-label="PU TTC"><input inputMode="decimal" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} aria-label="Prix unitaire TTC" aria-invalid={l.unitPriceTtcCents === null} /></td>
                  <td data-label="TVA">
                    <select value={l.vatRateBp} onChange={(e) => setLine(l.key, { vatRateBp: +e.target.value })} aria-label="TVA">
                      {activeRates.map((t) => <option key={t.id} value={t.rateBp}>{formatRate(t.rateBp)}</option>)}
                    </select>
                  </td>
                  <td data-label="PU HT" className="right muted">{l.unitPriceTtcCents !== null ? <Money cents={Number(htFromTtc(l.unitPriceTtcCents, l.vatRateBp))} /> : "—"}</td>
                  <td data-label="Total TTC" className="right"><strong>{l.quantityMilli && l.unitPriceTtcCents !== null ? <Money cents={Number(lineTtcCents(l.quantityMilli, l.unitPriceTtcCents))} /> : "—"}</strong></td>
                  <td className="right cell-actions" style={{ whiteSpace: "nowrap" }}>
                    <button type="button" className="btn-ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter"><ArrowUp size={16} strokeWidth={1.5} aria-hidden /></button>
                    <button type="button" className="btn-ghost" disabled={i === lines.length - 1} onClick={() => move(i, 1)} aria-label="Descendre"><ArrowDown size={16} strokeWidth={1.5} aria-hidden /></button>
                    <button type="button" className="btn-ghost" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Supprimer la ligne"><X size={16} strokeWidth={1.5} aria-hidden /></button>
                  </td>
                </tr>
              ))}
              {!lines.length && <tr><td colSpan={8} className="muted">Aucune ligne. Recherchez un produit ci-dessus ou ajoutez une ligne libre.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ margin: "8px 0 0" }}>Le prix saisi est le TTC : le total TTC est exactement la somme des lignes, le HT et la TVA en sont déduits. La facture imprimée reste présentée en HT.</p>
        {rates.length > 1 && <div className="alert alert-warn">Une facture ne peut avoir qu'un seul taux de TVA (ici : {rates.map(formatRate).join(" et ")}).</div>}

        <div className="row" style={{ alignItems: "flex-start", marginTop: 16 }}>
          <label style={{ flex: 1, minWidth: 240 }}>Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          <div className="totals">
            <div><span>Total HT</span><Money cents={Number(totals.htCents)} label={company.currencyLabel} /></div>
            <div><span>TVA {rates.length === 1 ? formatRate(rates[0]) : ""}</span><Money cents={Number(totals.vatCents)} label={company.currencyLabel} /></div>
            <div className="grand"><span>Total TTC</span><Money cents={Number(totals.ttcCents)} label={company.currencyLabel} /></div>
          </div>
        </div>
      </div>

      <ErrorBox error={act.error} />
      <div className="row form-actions">
        <button className="btn" disabled={act.busy || problems.length > 0} title={problems[0]}>{editing ? "Enregistrer les modifications" : "Enregistrer la facture"}</button>
        <button type="button" className="btn-secondary" onClick={() => router.back()}>Annuler</button>
        <span className="small muted kbd-hint"><kbd>Ctrl</kbd>+<kbd>Entrée</kbd> enregistrer · <kbd>Ctrl</kbd>+<kbd>K</kbd> produit · <kbd>Alt</kbd>+<kbd>N</kbd> ligne libre</span>
        {problems.length > 0 && <span className="small field-msg bad">{problems[0]}</span>}
      </div>

      {grid && (
        <CategoryGrid
          lines={lines.map((l) => ({ productId: l.productId, qty: l.qty, price: l.price, vatRateBp: l.vatRateBp }))}
          invoiceRate={rates.length === 1 ? rates[0] : null}
          onClose={() => setGrid(false)}
          onApply={(changes) => {
            setLines((ls) => {
              let next = [...ls];
              for (const c of changes) {
                const idx = next.findIndex((l) => l.productId === c.product.id);
                if (!c.qty) { if (idx >= 0) next = next.filter((_, j) => j !== idx); }
                else if (idx >= 0) next[idx] = { ...next[idx], qty: c.qty }; // ligne existante : seule la quantité change (prix figé)
                else next.push({ key: ++keySeq, productId: c.product.id, reference: c.product.reference, designation: c.product.designation,
                  unit: c.product.unit, qty: c.qty, price: plain(c.product.unitPriceTtcCents), vatRateBp: c.product.vatRateBp });
              }
              return next;
            });
            setGrid(false);
          }}
        />
      )}
      {newClient && <ClientModal onClose={() => setNewClient(false)} onSaved={(c) => { setNewClient(false); refreshList("/clients", true).catch(() => {}); setClientId(c.id); setClientLabel(`${c.code} · ${c.name}`); }} />}
    </form>
  );
}
