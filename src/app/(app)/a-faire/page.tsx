"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/client/api";
import { useList } from "@/client/lists";
import { useSession } from "@/client/session";
import type { Client } from "@/client/types";
import { ErrorBox, Money, frDate, today, useAction, useLoad } from "@/client/ui";
import { formatCents, parseCents } from "@/lib/money";

// Paiements reçus (virements, chèques) notés chaque jour, en attendant d'en faire la facture.
type Todo = { id: string; date: string; amountCents: number; designation: string; clientName: string; companyId: string; paymentMethod: string; done: boolean };
type Fields = Omit<Todo, "id">;
const PAYMENTS = ["Virement", "Chèque", "Chèque Tijari"]; // mêmes valeurs que TODO_PAYMENTS côté serveur
const plain = (cents: number) => formatCents(cents).replace(/\u202f/g, "");
const fields = ({ id: _, ...f }: Todo): Fields => ({ ...f, date: f.date.slice(0, 10) });

export default function TodosPage() {
  const { companies, company, canWrite } = useSession();
  const { data, error, setData } = useLoad(() => api<Todo[]>("/todos"), [], "todos");
  const { items: clients } = useList<Client>("/clients");
  const act = useAction();
  const [tab, setTab] = useState<"todo" | "done" | "all">("todo");
  const blank = { date: today(), amount: "", designation: "", clientName: "", companyId: company.id, paymentMethod: PAYMENTS[0] };
  const [draft, setDraft] = useState(blank);
  const all = data ?? [];
  const rows = all.filter((t) => tab === "all" || (tab === "done") === t.done);
  const companyName = (id: string) => companies.find((c) => c.id === id)?.name ?? "—";

  // Affiché tout de suite, enregistré en fond ; remis comme avant si le serveur refuse.
  const put = (row: Todo) => setData((l) => l && l.map((x) => (x.id === row.id ? row : x)));
  const save = (t: Todo, p: Partial<Fields>) => {
    put({ ...t, ...p });
    return act.run(async () => {
      try { put(await api<Todo>(`/todos/${t.id}`, { method: "PUT", body: { ...fields(t), ...p } })); } catch (e) { put(t); throw e; }
    });
  };
  const saveAmount = (t: Todo, v: string) => {
    const amountCents = parseCents(v);
    if (amountCents === null) return act.setError("Montant invalide.");
    if (amountCents !== t.amountCents) save(t, { amountCents });
  };
  const add = () => act.run(async () => {
    const amountCents = parseCents(draft.amount);
    if (amountCents === null) throw new Error("Montant invalide.");
    if (!draft.designation.trim()) throw new Error("La désignation est obligatoire.");
    if (!draft.clientName.trim()) throw new Error("Le client est obligatoire.");
    const { amount: _, ...rest } = draft;
    const saved = await api<Todo>("/todos", { body: { ...rest, amountCents } });
    setDraft({ ...blank, date: draft.date, companyId: draft.companyId, paymentMethod: draft.paymentMethod });
    setData((l) => [saved, ...(l ?? [])]);
    if (tab === "done") setTab("todo");
  });
  const remove = (t: Todo) => act.run(async () => { await api(`/todos/${t.id}`, { method: "DELETE" }); setData((l) => l && l.filter((x) => x.id !== t.id)); });
  const enter = (e: React.KeyboardEvent) => e.key === "Enter" && add();
  const pending = all.filter((t) => !t.done).length;

  return (
    <>
      <div className="page-head">
        <h1>Factures à faire</h1>
        <span className="muted small">Toutes entreprises</span>
      </div>
      <div className="page-tabs" role="tablist" aria-label="Factures à faire">
        {([["todo", "À faire", pending], ["done", "Faites", all.length - pending], ["all", "Toutes", all.length]] as const).map(([k, label, n]) => (
          <button key={k} role="tab" className="page-tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {label}<span className="count">{data ? n : ""}</span>
          </button>
        ))}
      </div>
      <ErrorBox error={error || act.error} />
      <datalist id="todo-clients">{clients?.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <div className="card">
        <div className="table-wrap">
          <table className="todo-table">
            <thead><tr>
              <th className="right" style={{ width: 120 }}>Montant</th><th>Désignation</th><th style={{ width: "20%" }}>Client</th><th style={{ width: 150 }}>Entreprise</th>
              <th style={{ width: 150 }}>Paiement</th><th style={{ width: 150 }}>Date</th><th style={{ width: 48 }}>Faite</th><th style={{ width: 40 }} />
            </tr></thead>
            <tbody>
              {canWrite && (
                <tr>
                  <td><input value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} onKeyDown={enter} inputMode="decimal" className="right" placeholder="0,00" aria-label="Montant" autoFocus /></td>
                  <td><input value={draft.designation} onChange={(e) => setDraft({ ...draft, designation: e.target.value })} onKeyDown={enter} placeholder="Ce que le client a pris" aria-label="Désignation" /></td>
                  <td><input value={draft.clientName} onChange={(e) => setDraft({ ...draft, clientName: e.target.value })} onKeyDown={enter} list="todo-clients" placeholder="Nom du client" aria-label="Client" /></td>
                  <td><select value={draft.companyId} onChange={(e) => setDraft({ ...draft, companyId: e.target.value })} aria-label="Entreprise">
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select></td>
                  <td><select value={draft.paymentMethod} onChange={(e) => setDraft({ ...draft, paymentMethod: e.target.value })} aria-label="Mode de paiement">
                    {PAYMENTS.map((p) => <option key={p}>{p}</option>)}
                  </select></td>
                  <td><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} aria-label="Date" /></td>
                  <td />
                  <td><button className="btn-ghost" disabled={act.busy} onClick={add} aria-label="Ajouter"><Plus size={16} strokeWidth={1.5} aria-hidden /></button></td>
                </tr>
              )}
              {rows.map((t) => canWrite ? (
                <tr key={t.id + t.amountCents + t.designation + t.clientName + t.date} style={t.done ? { opacity: 0.6 } : undefined}>
                  <td><input defaultValue={plain(t.amountCents)} inputMode="decimal" className="right" aria-label="Montant" onBlur={(e) => saveAmount(t, e.target.value)} /></td>
                  <td><input defaultValue={t.designation} aria-label="Désignation" onBlur={(e) => e.target.value !== t.designation && save(t, { designation: e.target.value })} /></td>
                  <td><input defaultValue={t.clientName} list="todo-clients" aria-label="Client" onBlur={(e) => e.target.value !== t.clientName && save(t, { clientName: e.target.value })} /></td>
                  <td><select value={t.companyId} onChange={(e) => save(t, { companyId: e.target.value })} aria-label="Entreprise">
                    {!companies.some((c) => c.id === t.companyId) && <option value={t.companyId}>—</option>}
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select></td>
                  <td><select value={t.paymentMethod} onChange={(e) => save(t, { paymentMethod: e.target.value })} aria-label="Mode de paiement">
                    {PAYMENTS.map((p) => <option key={p}>{p}</option>)}
                  </select></td>
                  <td><input type="date" defaultValue={t.date.slice(0, 10)} aria-label="Date" onBlur={(e) => e.target.value && e.target.value !== t.date.slice(0, 10) && save(t, { date: e.target.value })} /></td>
                  <td><input type="checkbox" checked={t.done} onChange={(e) => save(t, { done: e.target.checked })} aria-label="Facture faite" /></td>
                  <td><button className="btn-ghost" disabled={act.busy} onClick={() => remove(t)} aria-label={`Supprimer ${t.designation}`}><X size={16} strokeWidth={1.5} aria-hidden /></button></td>
                </tr>
              ) : (
                <tr key={t.id}>
                  <td className="right"><Money cents={t.amountCents} label={company.currencyLabel} /></td><td>{t.designation}</td><td>{t.clientName}</td>
                  <td>{companyName(t.companyId)}</td><td>{t.paymentMethod}</td><td>{frDate(t.date)}</td><td>{t.done ? "Oui" : ""}</td><td />
                </tr>
              ))}
              {data && rows.length === 0 && <tr><td colSpan={8} className="muted">Rien ici pour l&apos;instant.</td></tr>}
            </tbody>
            <tfoot><tr><td className="right"><Money cents={rows.reduce((s, t) => s + t.amountCents, 0)} label={company.currencyLabel} /></td><td colSpan={7}>Total ({rows.length})</td></tr></tfoot>
          </table>
        </div>
      </div>
    </>
  );
}
