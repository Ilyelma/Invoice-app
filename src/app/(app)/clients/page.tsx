"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { api } from "@/client/api";
import { useList } from "@/client/lists";
import { useSession } from "@/client/session";
import { ClientModal } from "@/client/client-form";
import { ErrorBox, Modal, useAction } from "@/client/ui";
import type { Client } from "@/client/types";
import { Pager, SortTh, useSortPage } from "@/client/table";

const SORT_KEYS: Record<string, (c: Client) => string> = { code: (c) => c.code, name: (c) => c.name, city: (c) => c.city };

export default function ClientsPage() {
  const { canWrite } = useSession();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState<"0" | "1" | "all">("0");
  const { items, error, reload } = useList<Client>("/clients");
  // Filtres appliqués dans le navigateur (mêmes règles que le serveur) : instantanés
  const n = q.trim().toLowerCase();
  const data = items?.filter((c) => (archived === "all" || c.archived === (archived === "1"))
    && (!n || c.name.toLowerCase().includes(n) || c.code.toLowerCase().includes(n)));
  const t = useSortPage(data, SORT_KEYS, { by: "", dir: "asc" });
  const [edit, setEdit] = useState<Client | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const act = useAction();

  const toggleArchive = (c: Client) => act.run(async () => { await api(`/clients/${c.id}`, { method: "PUT", body: { ...c, archived: !c.archived } }); reload(); });
  const remove = (c: Client) => act.run(async () => {
    if (!confirm(`Supprimer définitivement le client ${c.code} « ${c.name} » ?\nLes factures existantes gardent ses coordonnées.`)) return;
    await api(`/clients/${c.id}`, { method: "DELETE" }); reload();
  });

  return (
    <>
      <div className="page-head">
        <h1>Clients</h1>
        <span className="muted small">Communs à toutes les entreprises</span>
        <div className="spacer" />
        {canWrite && <button className="btn-secondary" onClick={() => setImporting(true)}>Importer depuis Excel</button>}
        {canWrite && <button className="btn" onClick={() => setEdit("new")}><Plus size={16} strokeWidth={1.5} aria-hidden />Nouveau client</button>}
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Rechercher un client" value={q} onChange={(e) => { setQ(e.target.value); t.setPage(1); }} aria-label="Rechercher" />
        <select value={archived} onChange={(e) => { setArchived(e.target.value as typeof archived); t.setPage(1); }} aria-label="Archivage">
          <option value="0">Actifs</option><option value="1">Archivés</option><option value="all">Tous</option>
        </select>
      </div>
      <ErrorBox error={error || act.error} />
      <div className="table-wrap">
        <table>
          <thead><tr><SortTh k="code" label="Code" t={t} /><SortTh k="name" label="Nom" t={t} /><th>Identifiants</th><SortTh k="city" label="Ville" t={t} /><th>Contact</th><th /></tr></thead>
          <tbody>
            {t.shown?.map((c) => (
              <tr key={c.id} className={c.archived ? "archived" : ""}>
                <td>{c.code}</td>
                <td>{c.name}{c.archived && <> <span className="badge">archivé</span></>}</td>
                <td className="small">{c.taxIds.map((t) => `${t.label} ${t.value}`).join(" · ")}</td>
                <td>{c.city}</td>
                <td className="small">{[c.phone, c.email].filter(Boolean).join(" · ")}</td>
                <td className="right">
                  {canWrite && <div className="row" style={{ justifyContent: "flex-end" }}>
                    <button className="btn-ghost" onClick={() => setEdit(c)}>Modifier</button>
                    <button className="btn-ghost" onClick={() => toggleArchive(c)}>{c.archived ? "Désarchiver" : "Archiver"}</button>
                    <button className="btn-ghost" onClick={() => remove(c)}>Supprimer</button>
                  </div>}
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={6} className="muted">Aucun client.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager total={data.length} noun="client" {...t} />}
      {edit && <ClientModal client={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}
    </>
  );
}

type Report = {
  columns: Record<string, string>; created: number; updated: number;
  errors: { row: number; message: string }[];
  preview: { row: number; code: string; name: string; ice: string; city: string; action: string }[];
};
const FIELD_LABEL: Record<string, string> = { code: "Numéro client", name: "Nom / raison sociale", ice: "ICE", address: "Adresse", city: "Ville",
  phone: "Téléphone", mobile: "Portable (avec le téléphone)", website: "Site internet (dans les notes)", email: "E-mail" };

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const act = useAction();
  const send = (f: File, apply: boolean) => act.run(async () => {
    const form = new FormData();
    form.append("file", f);
    const r = await api<Report>("/clients/import" + (apply ? "?apply=1" : ""), { method: "POST", form });
    if (apply) onDone(); else setReport(r);
  });
  const total = report ? report.created + report.updated : 0;

  return (
    <Modal title="Importer des clients" onClose={onClose}>
      <p className="small muted">
        Fichier <strong>.xlsx</strong> ou <strong>.csv</strong>. Première ligne = intitulés : Numéro client, Nom prénom ou raison sociale, ICE, Adresse, Ville,
        Téléphone, Portable, Site internet, E-mail. Les trois premiers sont obligatoires. Un numéro client qui existe déjà met à jour sa fiche
        (les cellules vides gardent l&apos;ancienne valeur). Les factures déjà émises ne changent pas.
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
          </div>
          {report.errors.length > 0 && (
            <ul className="small" style={{ color: "var(--danger)" }}>{report.errors.slice(0, 20).map((e) => <li key={e.row}>Ligne {e.row} : {e.message}</li>)}</ul>
          )}
          <div className="table-wrap" style={{ maxHeight: 260, overflow: "auto", marginTop: 8 }}>
            <table>
              <thead><tr><th>Ligne</th><th>N° client</th><th>Nom</th><th>ICE</th><th>Ville</th><th>Action</th></tr></thead>
              <tbody>
                {report.preview.slice(0, 200).map((p) => (
                  <tr key={p.row}><td>{p.row}</td><td>{p.code}</td><td>{p.name}</td><td>{p.ice}</td><td>{p.city}</td><td className="small">{p.action}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="modal-actions">
        <button className="btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={!report || act.busy || total === 0} onClick={() => file && send(file, true)}>
          Importer {report ? total : ""} client(s)
        </button>
      </div>
    </Modal>
  );
}
