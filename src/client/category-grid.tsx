"use client";
// Saisie rapide : tous les produits d'une catégorie avec une case quantité, pour remplir beaucoup de lignes d'un coup.
import { useEffect, useMemo, useState } from "react";
import { api, qs } from "./api";
import { useSession } from "./session";
import { ErrorBox, Modal, Money } from "./ui";
import type { Product } from "./types";
import { formatRate, parseCents, parseQuantityMilli, ttcCents } from "@/lib/money";

type Existing = { productId: string | null; qty: string; price: string; vatRateBp: number };
export type GridChange = { product: Product; qty: string };

export function CategoryGrid({ lines, invoiceRate, onClose, onApply }: {
  lines: Existing[]; invoiceRate: number | null; onClose: () => void; onApply: (changes: GridChange[]) => void;
}) {
  const { categories } = useSession();
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  const [seen, setSeen] = useState<Map<string, Product>>(new Map()); // produits vus dans toutes les catégories parcourues
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.filter((l) => l.productId).map((l) => [l.productId!, l.qty])));
  const existing = useMemo(() => new Map(lines.filter((l) => l.productId).map((l) => [l.productId!, l])), [lines]);

  useEffect(() => {
    setProducts(null);
    api<Product[]>("/products" + qs({ categoryId })).then((ps) => {
      setProducts(ps);
      setSeen((m) => new Map([...m, ...ps.map((p) => [p.id, p] as const)]));
    }).catch((e) => setError(e.message));
  }, [categoryId]);

  // Taux de la facture : celui des lignes déjà présentes, sinon celui des premières quantités saisies.
  const chosenRates = new Set([...(invoiceRate !== null ? [invoiceRate] : []),
    ...[...seen.values()].filter((p) => parseQuantityMilli(qty[p.id] ?? "") && !existing.has(p.id)).map((p) => p.vatRateBp)]);
  const rate = invoiceRate ?? (chosenRates.size === 1 ? [...chosenRates][0] : null);
  const filled = Object.values(qty).filter((v) => parseQuantityMilli(v)).length;
  const bad = Object.entries(qty).filter(([, v]) => v.trim() && !parseQuantityMilli(v) && v.trim() !== "0").length;

  const apply = () => {
    const changes: GridChange[] = [];
    for (const p of seen.values()) {
      const v = (qty[p.id] ?? "").trim();
      const had = existing.get(p.id);
      if (!v || v === "0" || parseQuantityMilli(v) === 0) { if (had) changes.push({ product: p, qty: "" }); continue; }
      if (!parseQuantityMilli(v)) continue;
      if (!had || had.qty !== v) changes.push({ product: p, qty: v });
    }
    onApply(changes);
  };

  return (
    <Modal title="Saisie par catégorie" onClose={onClose}>
      <div className="row" style={{ marginBottom: 8 }}>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Catégorie" autoFocus>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="">Toutes les catégories</option>
          <option value="none">Sans catégorie</option>
        </select>
        <span className="small muted">Tapez les quantités (Tab pour passer au suivant). 0 ou vide retire le produit.</span>
      </div>
      {rate !== null && <div className="small" style={{ marginBottom: 6 }}>TVA de la facture : <strong>{formatRate(rate)}</strong> — les produits à un autre taux sont grisés.</div>}
      <ErrorBox error={error} />
      <div className="table-wrap" style={{ maxHeight: "55vh", overflow: "auto" }}>
        <table className="lines-table">
          <thead><tr><th>Réf.</th><th>Désignation</th><th>Unité</th><th className="right">PU TTC</th><th>TVA</th><th style={{ width: 90 }}>Qté</th></tr></thead>
          <tbody>
            {products?.map((p) => {
              const had = existing.get(p.id);
              // Produit déjà sur la facture : on montre SON prix figé, pas le prix actuel du produit.
              const ht = had ? parseCents(had.price) ?? p.unitPriceHtCents : p.unitPriceHtCents;
              const vat = had ? had.vatRateBp : p.vatRateBp;
              const off = rate !== null && vat !== rate;
              const v = qty[p.id] ?? "";
              return (
                <tr key={p.id} style={off ? { opacity: 0.45 } : undefined}>
                  <td>{p.reference}</td><td>{p.designation}</td><td>{p.unit}</td>
                  <td className="right"><Money cents={Number(ttcCents(ht, vat))} />{had && <div className="small muted">prix de la facture</div>}</td>
                  <td>{formatRate(vat)}</td>
                  <td><input inputMode="decimal" value={v} disabled={off} aria-label={`Quantité ${p.reference}`}
                    aria-invalid={!!v.trim() && v.trim() !== "0" && !parseQuantityMilli(v)}
                    title={off ? "Taux de TVA différent de celui de la facture" : undefined}
                    onChange={(e) => setQty({ ...qty, [p.id]: e.target.value })} /></td>
                </tr>
              );
            })}
            {products?.length === 0 && <tr><td colSpan={6} className="muted">Aucun produit dans cette catégorie.</td></tr>}
            {!products && <tr><td colSpan={6} className="muted">Chargement…</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="modal-actions">
        <span className="small muted" style={{ marginRight: "auto" }}>{filled} produit(s) avec quantité{bad ? ` · ${bad} quantité(s) invalide(s)` : ""}</span>
        <button className="btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" onClick={apply} disabled={!products || bad > 0}>Ajouter à la facture</button>
      </div>
    </Modal>
  );
}
