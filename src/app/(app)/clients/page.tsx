"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { api } from "@/client/api";
import { useList } from "@/client/lists";
import { useSession } from "@/client/session";
import { ClientModal } from "@/client/client-form";
import { ErrorBox, useAction } from "@/client/ui";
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
    </>
  );
}
