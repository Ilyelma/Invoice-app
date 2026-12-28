"use client";
// Calcul de lot (remplace l'Excel) : montant visé en haut, quantités et prix par catégorie jusqu'à tomber dessus,
// puis envoi des lignes vers une nouvelle facture et/ou mise à jour des prix des produits.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/client/api";
import { LOT_TO_INVOICE } from "@/client/invoice-form";
import { refreshList, useList } from "@/client/lists";
import { useSession } from "@/client/session";
import type { Product } from "@/client/types";
import { ErrorBox, Money, useAction } from "@/client/ui";
import { formatCents, formatRate, htFromTtc, lineTtcCents, parseCents, parseQuantityMilli } from "@/lib/money";
import { adjustPrices } from "@/lib/lot";

type Lot = { target: string; qty: Record<string, string>; price: Record<string, string> };
const KEY = "calcul-lot"; // gardé dans le navigateur : on retrouve son lot en revenant sur la page
const plain = (cents: number) => formatCents(cents).replace(/\u202f/g, "");
const empty: Lot = { target: "", qty: {}, price: {} };

export default function LotPage() {
  const router = useRouter();
  const { categories, company, canWrite } = useSession();
  const { items, error, reload } = useList<Product>("/products");
  const [lot, setLot] = useState<Lot>(empty);
  const [tab, setTab] = useState<string>(categories[0]?.id ?? "");
  const act = useAction();
  const [done, setDone] = useState("");

  useEffect(() => { try { setLot({ ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }); } catch {} }, []);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(lot)); }, [lot]);
  useEffect(() => { if (!tab && categories[0]) setTab(categories[0].id); }, [categories, tab]);

  const products = useMemo(() => (items ?? []).filter((p) => !p.archived), [items]);
  const priceOf = (p: Product) => lot.price[p.id] ?? plain(p.unitPriceTtcCents);
  const rows = products.map((p) => {
    const q = parseQuantityMilli(lot.qty[p.id] ?? "");
    const c = parseCents(priceOf(p));
    return { p, q, c, total: q && c !== null ? Number(lineTtcCents(q, c)) : 0, changed: c !== null && c !== p.unitPriceTtcCents };
  });
  const inLot = rows.filter((r) => r.q && r.c !== null);
  const changed = rows.filter((r) => r.changed);
  const target = parseCents(lot.target);
  const sum = inLot.reduce((s, r) => s + r.total, 0);
  const gap = target === null ? null : target - sum;
  const rates = [...new Set(inLot.map((r) => r.p.vatRateBp))];
  const shown = rows.filter((r) => (tab === "lot" ? r.q : tab === "none" ? !r.p.categoryId : r.p.categoryId === tab));
  const count = (id: string) => inLot.filter((r) => (id === "none" ? !r.p.categoryId : r.p.categoryId === id)).length;

  const set = (field: "qty" | "price", id: string, v: string) => { setDone(""); setLot((l) => ({ ...l, [field]: { ...l[field], [id]: v } })); };
  const adjust = () => {
    if (!target) return act.setError("Indiquez d'abord le montant visé.");
    if (!inLot.length) return act.setError("Mettez au moins une quantité.");
    const prices = adjustPrices(inLot.map((r) => ({ quantityMilli: r.q!, unitPriceTtcCents: r.c! })), target);
    act.setError(""); setDone("");
    setLot((l) => ({ ...l, price: { ...l.price, ...Object.fromEntries(inLot.map((r, i) => [r.p.id, plain(prices[i])])) } }));
  };
  const updatePrices = () => act.run(async () => {
    await api("/products/bulk", { method: "POST", body: { action: "price", ids: changed.map((r) => r.p.id), prices: changed.map((r) => r.c) } });
    await refreshList("/products", true);
    reload();
    // Les prix saisis deviennent les prix des produits : plus rien à mettre à jour.
    setLot((l) => ({ ...l, price: Object.fromEntries(Object.entries(l.price).filter(([id]) => !changed.some((r) => r.p.id === id))) }));
    setDone(`${changed.length} prix mis à jour.`);
  });
  const toInvoice = () => {
    if (rates.length > 1) return act.setError(`Une facture ne peut avoir qu'un seul taux de TVA (ici : ${rates.map(formatRate).join(" et ")}).`);
    sessionStorage.setItem(LOT_TO_INVOICE, JSON.stringify(inLot.map((r) => ({
      productId: r.p.id, reference: r.p.reference, designation: r.p.designation, unit: r.p.unit, qty: lot.qty[r.p.id], price: plain(r.c!), vatRateBp: r.p.vatRateBp,
    }))));
    router.push("/factures/nouvelle");
  };
  const clear = () => { setDone(""); setLot({ ...empty, target: lot.target }); };

  if (!canWrite) return <p className="muted">Accès en lecture seule.</p>;
  return (
    <>
      <div className="page-head"><h1>Calcul de lot</h1></div>
      <div className="card">
        <div className="row" style={{ alignItems: "flex-end", gap: 24 }}>
          <label style={{ width: 200 }}>Montant visé (TTC)
            <input inputMode="decimal" className="right" value={lot.target} placeholder="0,00" autoFocus aria-invalid={!!lot.target && target === null}
              onChange={(e) => setLot({ ...lot, target: e.target.value })} />
          </label>
          <div><div className="small muted">Total du lot ({inLot.length} produit{inLot.length > 1 ? "s" : ""})</div><strong><Money cents={sum} label={company.currencyLabel} /></strong></div>
          <div><div className="small muted">Reste à placer</div>
            <strong className={gap === null ? "" : gap === 0 ? "field-msg good" : "field-msg bad"} style={{ fontSize: "inherit" }}>
              {gap === null ? "—" : <Money cents={gap} label={company.currencyLabel} />}
            </strong>
          </div>
          <div className="row" style={{ marginLeft: "auto" }}>
            <button className="btn-secondary" onClick={adjust} disabled={!inLot.length || !target} title="Tous les prix du lot suivent la même proportion pour tomber sur le montant visé">Ajuster les prix au montant</button>
            <button className="btn-secondary" onClick={clear} disabled={!inLot.length && !changed.length}>Vider</button>
          </div>
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn" onClick={toInvoice} disabled={!inLot.length}>Envoyer vers la facture</button>
          <button className="btn-secondary" onClick={updatePrices} disabled={act.busy || !changed.length || changed.some((r) => r.c === null)}>
            Mettre à jour les prix{changed.length ? ` (${changed.length})` : ""}
          </button>
          {done && <span className="small field-msg good">{done}</span>}
          {rates.length > 1 && <span className="small field-msg bad">Le lot mélange plusieurs taux de TVA ({rates.map(formatRate).join(", ")}).</span>}
        </div>
      </div>
      <ErrorBox error={error || act.error} />

      <div className="page-tabs" role="tablist" aria-label="Catégories">
        {[...categories.map((c) => [c.id, c.name] as const), ["none", "Sans catégorie"] as const].map(([id, name]) => (
          <button key={id} role="tab" className="page-tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}{count(id) > 0 && <span className="count">{count(id)}</span>}</button>
        ))}
        <button role="tab" className="page-tab" aria-selected={tab === "lot"} onClick={() => setTab("lot")}>Tout le lot{inLot.length > 0 && <span className="count">{inLot.length}</span>}</button>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="lines-table">
            <thead><tr>
              <th style={{ width: 90 }}>Réf.</th><th>Désignation</th><th className="right" style={{ width: 110 }}>PU HT</th><th style={{ width: 70 }}>TVA</th>
              <th style={{ width: 130 }}>PU TTC</th><th style={{ width: 100 }}>Qté</th><th className="right" style={{ width: 130 }}>Total TTC</th>
            </tr></thead>
            <tbody>
              {shown.map(({ p, q, c, total, changed: ch }) => (
                <tr key={p.id} style={q ? undefined : { opacity: 0.75 }}>
                  <td>{p.reference}</td><td>{p.designation}</td>
                  <td className="right muted">{c !== null ? <Money cents={Number(htFromTtc(c, p.vatRateBp))} /> : "—"}</td>
                  <td>{formatRate(p.vatRateBp)}</td>
                  <td>
                    <input inputMode="decimal" value={priceOf(p)} aria-label={`Prix TTC ${p.reference}`} aria-invalid={c === null} onChange={(e) => set("price", p.id, e.target.value)} />
                    {ch && <div className="small muted">avant : {formatCents(p.unitPriceTtcCents)}</div>}
                  </td>
                  <td><input inputMode="decimal" value={lot.qty[p.id] ?? ""} aria-label={`Quantité ${p.reference}`}
                    aria-invalid={!!lot.qty[p.id]?.trim() && !q} onChange={(e) => set("qty", p.id, e.target.value)} /></td>
                  <td className="right">{q ? <strong><Money cents={total} /></strong> : ""}</td>
                </tr>
              ))}
              {items && shown.length === 0 && <tr><td colSpan={7} className="muted">{tab === "lot" ? "Aucune quantité saisie." : "Aucun produit dans cette catégorie."}</td></tr>}
              {!items && <tr><td colSpan={7} className="muted">Chargement…</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
