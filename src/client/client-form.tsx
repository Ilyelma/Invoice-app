"use client";
import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "./api";
import { ErrorBox, Modal, useAction } from "./ui";
import type { Client, TaxId } from "./types";

type Draft = Omit<Client, "id"> & { id?: string };
const empty: Draft = { code: "", name: "", kind: "Professionnel", taxIds: [{ label: "ICE", value: "" }], address: "", city: "", email: "", phone: "", notes: "", archived: false };

/** Fenêtre de création / modification d'un client (aussi utilisée pour la création rapide depuis une facture). */
export function ClientModal({ client, onClose, onSaved }: { client?: Client; onClose: () => void; onSaved: (c: Client) => void }) {
  const [f, setF] = useState<Draft>(client ?? empty);
  const act = useAction();
  useEffect(() => {
    if (!client) api<{ code: string }>("/clients/next-code").then((r) => setF((x) => ({ ...x, code: x.code || r.code }))).catch(() => {});
  }, [client]);

  const setTax = (i: number, p: Partial<TaxId>) => setF({ ...f, taxIds: f.taxIds.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const save = () => act.run(async () => {
    if (!f.name.trim()) throw new Error("Le nom est obligatoire.");
    if (!f.code.trim()) throw new Error("Le code client est obligatoire.");
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) throw new Error("E-mail invalide.");
    const body = { ...f, taxIds: f.taxIds.filter((t) => t.label.trim() && t.value.trim()) };
    const saved = await api<Client>(f.id ? `/clients/${f.id}` : "/clients", { method: f.id ? "PUT" : "POST", body });
    onSaved(saved);
  });

  return (
    <Modal title={f.id ? "Modifier le client" : "Nouveau client"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid">
          <label>Code *<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></label>
          <label>Type
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              <option>Professionnel</option><option>Particulier</option><option value="">—</option>
            </select>
          </label>
          <label className="wide">Nom / raison sociale *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
          {f.taxIds.map((t, i) => (
            <div key={i} className="row wide">
              <input value={t.label} onChange={(e) => setTax(i, { label: e.target.value })} placeholder="Identifiant (ICE, IF…)" aria-label="Type d'identifiant" style={{ width: 140 }} />
              <input value={t.value} onChange={(e) => setTax(i, { value: e.target.value })} placeholder="Valeur" aria-label="Valeur de l'identifiant" style={{ flex: 1 }} />
              <button type="button" className="btn-ghost" onClick={() => setF({ ...f, taxIds: f.taxIds.filter((_, j) => j !== i) })} aria-label="Retirer"><X size={16} strokeWidth={1.5} aria-hidden /></button>
            </div>
          ))}
          <div className="wide"><button type="button" className="btn-ghost" onClick={() => setF({ ...f, taxIds: [...f.taxIds, { label: "", value: "" }] })}><Plus size={16} strokeWidth={1.5} aria-hidden />Identifiant fiscal</button></div>
          <label className="wide">Adresse<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
          <label>Ville<input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
          <label>Téléphone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label>E-mail<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label className="wide">Notes<textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        </div>
        {f.id && <p className="muted small">Les factures déjà enregistrées gardent les coordonnées d'origine du client.</p>}
        <ErrorBox error={act.error} />
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
          <button className="btn" disabled={act.busy}>Enregistrer</button>
        </div>
      </form>
    </Modal>
  );
}
