"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { api } from "@/client/api";
import { useList } from "@/client/lists";
import { useSession } from "@/client/session";
import { ErrorBox, Modal, Money, useAction } from "@/client/ui";
import type { Product } from "@/client/types";
import { formatCents, formatRate, htFromTtc, parseCents } from "@/lib/money";
import { Pager, SortTh, useSortPage } from "@/client/table";

const SORT_KEYS: Record<string, (p: Product) => string | number> = {
  reference: (p) => p.reference, designation: (p) => p.designation, category: (p) => p.category?.name ?? "",
  ttc: (p) => p.unitPriceTtcCents, vat: (p) => p.vatRateBp, ht: (p) => Number(htFromTtc(p.unitPriceTtcCents, p.vatRateBp)),
};

type Form = { id?: string; reference: string; designation: string; unit: string; price: string; vatRateBp: number; categoryId: string; archived: boolean };

export default function ProductsPage() {
  const { canWrite, taxRates, categories } = useSession();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState<"0" | "1" | "all">("0");
  const [categoryId, setCategoryId] = useState("");
  const { items, error, reload } = useList<Product>("/products");
  // Filtres appliqués dans le navigateur (mêmes règles que le serveur) : instantanés
  const n = q.trim().toLowerCase();
  const data = items?.filter((p) => (archived === "all" || p.archived === (archived === "1"))
    && (!categoryId || p.categoryId === (categoryId === "none" ? null : categoryId))
    && (!n || p.designation.toLowerCase().includes(n) || p.reference.toLowerCase().includes(n)));
  const t = useSortPage(data, SORT_KEYS, { by: "", dir: "asc" });
  const [form, setForm] = useState<Form | null>(null);
  // Sélection multiple : seuls les produits du filtre en cours sont concernés par les actions groupées.
  // La case d'en-tête coche la page affichée ; la barre propose ensuite d'étendre à tout le filtre.
  const [sel, setSel] = useState<Set<string>>(new Set());
  const picked = data?.filter((p) => sel.has(p.id)) ?? [];
  const pagePicked = !!t.shown?.length && t.shown.every((p) => sel.has(p.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const togglePage = () => setSel((s) => { const n = new Set(s); t.shown?.forEach((p) => (pagePicked ? n.delete(p.id) : n.add(p.id))); return n; });
  const [bulkCat, setBulkCat] = useState("");
  const [importing, setImporting] = useState(false);
  const act = useAction();
  const defaultRate = taxRates.find((t) => t.isDefault)?.rateBp ?? taxRates[0]?.rateBp ?? 0;

  const openNew = () => {
    // Référence proposée avec le préfixe des paramètres (modifiable)
    api<{ reference: string }>("/products/next-reference").then((r) => setForm((f) => (f && !f.id && !f.reference ? { ...f, reference: r.reference } : f))).catch(() => {});
    newForm();
  };
  const newForm = () => setForm({ reference: "", designation: "", unit: "u", price: "", vatRateBp: defaultRate, categoryId: categoryId === "none" ? "" : categoryId, archived: false });
  const openEdit = (p: Product) => setForm({ ...p, categoryId: p.categoryId ?? "", price: formatCents(p.unitPriceTtcCents).replace(/\u202f/g, "") });

  const save = () => act.run(async () => {
    const f = form!;
    const unitPriceTtcCents = parseCents(f.price);
    if (!f.reference.trim()) throw new Error("La référence est obligatoire.");
    if (unitPriceTtcCents === null) throw new Error("Prix TTC invalide (ex. 1 250,00).");
    const body = { reference: f.reference, designation: f.designation, unit: f.unit, unitPriceTtcCents, vatRateBp: f.vatRateBp, categoryId: f.categoryId || null, archived: f.archived };
    await api(f.id ? `/products/${f.id}` : "/products", { method: f.id ? "PUT" : "POST", body });
    setForm(null); reload();
  });

  const toggleArchive = (p: Product) => act.run(async () => {
    await api(`/products/${p.id}`, { method: "PUT", body: { ...p, archived: !p.archived } });
    reload();
  });

  const remove = (p: Product) => act.run(async () => {
    if (!confirm(`Supprimer définitivement le produit ${p.reference} ${p.designation ? `« ${p.designation} »` : ""} ?\nLes factures existantes ne changent pas. Pour seulement le masquer, utilisez « Archiver ».`)) return;
    await api(`/products/${p.id}`, { method: "DELETE" });
    reload();
  });

  const bulk = (action: "delete" | "category") => act.run(async () => {
    const n = picked.length;
    if (action === "delete" && !confirm(`Supprimer définitivement ${n} produit(s) ?\nLes factures existantes ne changent pas. Pour seulement les masquer, utilisez « Archiver ».`)) return;
    if (action === "category" && !bulkCat) throw new Error("Choisissez la catégorie à appliquer.");
    await api("/products/bulk", { method: "POST", body: { ids: picked.map((p) => p.id), action, categoryId: bulkCat === "none" ? null : bulkCat } });
    setSel(new Set()); setBulkCat(""); reload();
  });

  const formPrice = form ? parseCents(form.price) : null;
  return (
    <>
      <div className="page-head">
        <h1>Produits</h1>
        <span className="muted small">Communs à toutes les entreprises · stock illimité</span>
        <div className="spacer" />
        {canWrite && <button className="btn-secondary" onClick={() => setImporting(true)}>Importer depuis Excel</button>}
        {canWrite && <button className="btn" onClick={openNew}><Plus size={16} strokeWidth={1.5} aria-hidden />Nouveau produit</button>}
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Rechercher un produit" value={q} onChange={(e) => { setQ(e.target.value); t.setPage(1); }} aria-label="Rechercher" />
        <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); t.setPage(1); }} aria-label="Catégorie">
          <option value="">Toutes catégories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="none">Sans catégorie</option>
        </select>
        <select value={archived} onChange={(e) => { setArchived(e.target.value as typeof archived); t.setPage(1); }} aria-label="Archivage">
          <option value="0">Actifs</option><option value="1">Archivés</option><option value="all">Tous</option>
        </select>
      </div>
      <ErrorBox error={error || act.error} />
      {canWrite && picked.length > 0 && (
        <div className="toolbar bulk-bar">
          <strong>{picked.length} sélectionné(s)</strong>
          {data && picked.length < data.length && pagePicked && (
            <button className="btn-ghost" onClick={() => setSel(new Set(data.map((p) => p.id)))}>Sélectionner les {data.length} produits du filtre</button>
          )}
          <select value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} aria-label="Nouvelle catégorie">
            <option value="">Changer la catégorie…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">Sans catégorie</option>
          </select>
          <button className="btn-secondary" disabled={act.busy || !bulkCat} onClick={() => bulk("category")}>Appliquer</button>
          <button className="btn-danger" disabled={act.busy} onClick={() => bulk("delete")}>Supprimer</button>
          <button className="btn-ghost" onClick={() => setSel(new Set())}>Tout désélectionner</button>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr>{canWrite && <th className="cell-check"><input type="checkbox" checked={pagePicked} onChange={togglePage} aria-label="Sélectionner les produits de cette page" title="Sélectionner les produits de cette page" /></th>}
            <SortTh k="reference" label="Référence" t={t} /><SortTh k="designation" label="Désignation" t={t} /><SortTh k="category" label="Catégorie" t={t} />
            <SortTh k="ttc" label="Prix TTC" t={t} right /><SortTh k="vat" label="TVA" t={t} right /><SortTh k="ht" label="Prix HT" t={t} right /><th /></tr></thead>
          <tbody>
            {t.shown?.map((p) => (
              <tr key={p.id} className={p.archived ? "archived" : ""}>
                {canWrite && <td className="cell-check"><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Sélectionner ${p.reference}`} /></td>}
                <td className="num">{p.reference}</td>
                <td>{p.designation || <span className="muted">—</span>}{p.archived && <> <span className="badge">archivé</span></>}</td>
                <td>{p.category?.name}</td>
                <td className="right num"><strong><Money cents={p.unitPriceTtcCents} /></strong></td>
                <td className="right num">{formatRate(p.vatRateBp)}</td>
                <td className="right num muted"><Money cents={Number(htFromTtc(p.unitPriceTtcCents, p.vatRateBp))} /></td>
                <td className="right cell-actions">
                  {canWrite && <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                    <button className="btn-ghost" onClick={() => openEdit(p)}>Modifier</button>
                    <button className="btn-ghost" onClick={() => toggleArchive(p)}>{p.archived ? "Désarchiver" : "Archiver"}</button>
                    <button className="btn-ghost" onClick={() => remove(p)}>Supprimer</button>
                  </div>}
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={canWrite ? 8 : 7} className="muted">Aucun produit.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager total={data.length} noun="produit" {...t} />}

      {form && (
        <Modal title={form.id ? "Modifier le produit" : "Nouveau produit"} onClose={() => setForm(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="grid">
              <label>Référence *<input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} autoFocus /></label>
              <label className="wide">Désignation (facultative)<input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></label>
              <label>Prix unitaire TTC *<input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0,00" aria-invalid={!!form.price && formPrice === null} /></label>
              <label>TVA par défaut
                <select value={form.vatRateBp} onChange={(e) => setForm({ ...form, vatRateBp: +e.target.value })}>
                  {taxRates.filter((t) => t.active || t.rateBp === form.vatRateBp).map((t) => <option key={t.id} value={t.rateBp}>{t.label}</option>)}
                </select>
              </label>
              <label>Catégorie
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="">— Sans catégorie —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <div className="small" style={{ alignSelf: "end" }}>Prix HT : <strong>{formPrice === null ? "—" : formatCents(htFromTtc(formPrice, form.vatRateBp))}</strong></div>
            </div>
            {!categories.length && <p className="muted small">Les catégories se créent dans Paramètres → Catégories de produits.</p>}
            {form.id && <p className="muted small">Modifier ce produit ne change aucune facture déjà enregistrée.</p>}
            <ErrorBox error={act.error} />
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Annuler</button>
              <button className="btn" disabled={act.busy}>Enregistrer</button>
            </div>
          </form>
        </Modal>
      )}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}
    </>
  );
}

type Report = {
  columns: Record<string, string>; created: number; updated: number; categoriesCreated: string[];
  errors: { row: number; message: string }[];
  preview: { row: number; reference: string; designation: string; unitPriceTtcCents: number; vatRateBp: number; category: string; action: string }[];
};
const FIELD_LABEL: Record<string, string> = { reference: "Référence", designation: "Désignation", unit: "Unité", ht: "Prix HT (converti en TTC)", ttc: "Prix TTC", vat: "TVA", category: "Catégorie" };

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { reload } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const act = useAction();
  const send = (f: File, apply: boolean) => act.run(async () => {
    const form = new FormData();
    form.append("file", f);
    const r = await api<Report>("/products/import" + (apply ? "?apply=1" : ""), { method: "POST", form });
    if (apply) { await reload(); onDone(); } else setReport(r);
  });

  return (
    <Modal title="Importer des produits" onClose={onClose}>
      <p className="small muted">
        Fichier <strong>.xlsx</strong> ou <strong>.csv</strong> (les anciens .xls doivent être réenregistrés en .xlsx). Première ligne = intitulés :
        Référence, Désignation, Prix TTC <em>ou</em> Prix HT (converti en TTC), TVA, Catégorie. Une référence existante est mise à jour ; sans référence, une est créée (P0001…).
        Les factures déjà émises ne changent pas.
      </p>
      <input type="file" accept=".xlsx,.csv" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); setReport(null); if (f) send(f, false); }} />
      <ErrorBox error={act.error} />
      {report && (
        <>
          <p className="small">Colonnes reconnues : {Object.entries(report.columns).map(([h, f]) => `« ${h} » → ${FIELD_LABEL[f]}`).join(" · ")}</p>
          <div className="row">
            <span className="badge ok">{report.created} à créer</span>
            <span className="badge">{report.updated} à mettre à jour</span>
            {report.errors.length > 0 && <span className="badge alert">{report.errors.length} ligne(s) ignorée(s)</span>}
            {report.categoriesCreated.length > 0 && <span className="badge">Nouvelles catégories : {report.categoriesCreated.join(", ")}</span>}
          </div>
          {report.errors.length > 0 && (
            <ul className="small" style={{ color: "var(--danger)" }}>{report.errors.slice(0, 20).map((e) => <li key={e.row}>Ligne {e.row} : {e.message}</li>)}</ul>
          )}
          <div className="table-wrap" style={{ maxHeight: 260, overflow: "auto", marginTop: 8 }}>
            <table>
              <thead><tr><th>Ligne</th><th>Réf.</th><th>Désignation</th><th className="right">TTC</th><th>TVA</th><th>Catégorie</th><th>Action</th></tr></thead>
              <tbody>
                {report.preview.slice(0, 200).map((p) => (
                  <tr key={p.row}><td>{p.row}</td><td>{p.reference}</td><td>{p.designation}</td><td className="right"><Money cents={p.unitPriceTtcCents} /></td>
                    <td>{formatRate(p.vatRateBp)}</td><td>{p.category}</td><td className="small">{p.action}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="modal-actions">
        <button className="btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={!report || act.busy || report.created + report.updated === 0} onClick={() => file && send(file, true)}>
          Importer {report ? report.created + report.updated : ""} produit(s)
        </button>
      </div>
    </Modal>
  );
}
