"use client";
import { useState } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, Modal, Money, useAction, useLoad } from "@/client/ui";
import type { Product } from "@/client/types";
import { formatCents, formatRate, parseCents } from "@/lib/money";

type Form = { id?: string; reference: string; designation: string; unit: string; price: string; vatRateBp: number; category: string; archived: boolean };

export default function ProductsPage() {
  const { canWrite, taxRates } = useSession();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState<"0" | "1" | "all">("0");
  const { data, error, reload } = useLoad(() => api<Product[]>("/products" + qs({ q, archived })), [q, archived]);
  const [form, setForm] = useState<Form | null>(null);
  const act = useAction();
  const defaultRate = taxRates.find((t) => t.isDefault)?.rateBp ?? taxRates[0]?.rateBp ?? 0;

  const openNew = () => setForm({ reference: "", designation: "", unit: "u", price: "", vatRateBp: defaultRate, category: "", archived: false });
  const openEdit = (p: Product) => setForm({ ...p, price: formatCents(p.unitPriceHtCents).replace(/\u202f/g, "") });

  const save = () => act.run(async () => {
    const f = form!;
    const unitPriceHtCents = parseCents(f.price);
    if (!f.reference.trim()) throw new Error("La référence est obligatoire.");
    if (!f.designation.trim()) throw new Error("La désignation est obligatoire.");
    if (unitPriceHtCents === null) throw new Error("Prix HT invalide (ex. 1 250,00).");
    const body = { reference: f.reference, designation: f.designation, unit: f.unit, unitPriceHtCents, vatRateBp: f.vatRateBp, category: f.category, archived: f.archived };
    await api(f.id ? `/products/${f.id}` : "/products", { method: f.id ? "PUT" : "POST", body });
    setForm(null); reload();
  });

  const toggleArchive = (p: Product) => act.run(async () => {
    await api(`/products/${p.id}`, { method: "PUT", body: { ...p, archived: !p.archived } });
    reload();
  });

  const remove = (p: Product) => act.run(async () => {
    if (!confirm(`Supprimer définitivement le produit ${p.reference} « ${p.designation} » ?\nLes factures existantes ne changent pas. Pour seulement le masquer, utilisez « Archiver ».`)) return;
    await api(`/products/${p.id}`, { method: "DELETE" });
    reload();
  });

  return (
    <>
      <div className="page-head">
        <h1>Produits</h1>
        <span className="muted small">Communs à toutes les entreprises · stock illimité</span>
        <div className="spacer" />
        {canWrite && <button className="btn" onClick={openNew}>+ Nouveau produit</button>}
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Rechercher (référence, désignation)…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
        <select value={archived} onChange={(e) => setArchived(e.target.value as typeof archived)} aria-label="Archivage">
          <option value="0">Actifs</option><option value="1">Archivés</option><option value="all">Tous</option>
        </select>
      </div>
      <ErrorBox error={error || act.error} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Référence</th><th>Désignation</th><th>Catégorie</th><th>Unité</th><th className="right">Prix HT</th><th className="right">TVA</th><th /></tr></thead>
          <tbody>
            {data?.map((p) => (
              <tr key={p.id} className={p.archived ? "archived" : ""}>
                <td>{p.reference}</td>
                <td>{p.designation}{p.archived && <> <span className="badge">archivé</span></>}</td>
                <td>{p.category}</td>
                <td>{p.unit}</td>
                <td className="right"><Money cents={p.unitPriceHtCents} /></td>
                <td className="right">{formatRate(p.vatRateBp)}</td>
                <td className="right">
                  {canWrite && <div className="row" style={{ justifyContent: "flex-end" }}>
                    <button className="btn-ghost" onClick={() => openEdit(p)}>Modifier</button>
                    <button className="btn-ghost" onClick={() => toggleArchive(p)}>{p.archived ? "Désarchiver" : "Archiver"}</button>
                    <button className="btn-ghost" onClick={() => remove(p)}>Supprimer</button>
                  </div>}
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={7} className="muted">Aucun produit.</td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title={form.id ? "Modifier le produit" : "Nouveau produit"} onClose={() => setForm(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="grid">
              <label>Référence *<input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} autoFocus /></label>
              <label>Unité<input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="u, jour, h, voyage…" /></label>
              <label className="wide">Désignation *<input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></label>
              <label>Prix unitaire HT *<input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0,00" aria-invalid={!!form.price && parseCents(form.price) === null} /></label>
              <label>TVA par défaut
                <select value={form.vatRateBp} onChange={(e) => setForm({ ...form, vatRateBp: +e.target.value })}>
                  {taxRates.filter((t) => t.active || t.rateBp === form.vatRateBp).map((t) => <option key={t.id} value={t.rateBp}>{t.label}</option>)}
                </select>
              </label>
              <label>Catégorie<input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
            </div>
            {form.id && <p className="muted small">Modifier ce produit ne change aucune facture déjà enregistrée.</p>}
            <ErrorBox error={act.error} />
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Annuler</button>
              <button className="btn" disabled={act.busy}>Enregistrer</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
