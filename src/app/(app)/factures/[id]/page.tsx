"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use } from "react";
import { api } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, Money, frDate, frDateTime, useAction, useLoad } from "@/client/ui";
import { STATUS_LABEL, type Invoice } from "@/client/types";
import { formatCents, formatQuantity, formatRate } from "@/lib/money";

export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { canWrite, company } = useSession();
  const { data: inv, error, reload, setData } = useLoad(() => api<Invoice>(`/invoices/${id}`), [id]);
  const act = useAction();

  if (!inv) return <ErrorBox error={error} />;
  const cur = inv.currencyLabel;
  const toggleStatus = () => act.run(async () => {
    const status = inv.status === "PAYEE" ? "NON_PAYEE" : "PAYEE";
    setData({ ...inv, status }); // affiché tout de suite, enregistré ensuite
    try { await api(`/invoices/${id}/status`, { method: "PUT", body: { status } }); }
    catch (e) { setData(inv); throw e; }
    reload(); // historique à jour, en fond
  });
  const remove = () => act.run(async () => {
    const typed = prompt(`Supprimer définitivement la facture ${inv.number} (${formatCents(inv.totalTtcCents)} ${cur} TTC) ?\n\nLe numéro redeviendra libre et la suppression sera inscrite au journal d'audit.\nPour confirmer, tapez le numéro de la facture :`);
    if (typed === null) return;
    if (typed.trim() !== inv.number) throw new Error("Numéro saisi différent : suppression annulée.");
    await api(`/invoices/${id}`, { method: "DELETE" });
    router.push("/factures");
  });

  const cs = inv.clientSnapshot;
  return (
    <>
      <div className="page-head">
        <h1>Facture {inv.number}</h1>
        <span className={"badge " + (inv.status === "PAYEE" ? "ok" : "no")}>{STATUS_LABEL[inv.status]}</span>
        <div className="spacer" />
        <a className="btn-secondary" href={`/api/invoices/${id}/pdf`} target="_blank" rel="noreferrer">PDF</a>
        {canWrite && <>
          <button className="btn-secondary" onClick={toggleStatus} disabled={act.busy}>Marquer {inv.status === "PAYEE" ? "non payée" : "payée"}</button>
          <Link className="btn" href={`/factures/${id}/modifier`}>Modifier</Link>
          <button className="btn-danger" onClick={remove} disabled={act.busy}>Supprimer</button>
        </>}
      </div>
      {inv.companyId !== company.id && <div className="alert alert-warn">Cette facture appartient à une autre entreprise que l'entreprise active.</div>}
      <ErrorBox error={act.error} />

      <div className="card grid">
        <div><div className="small muted">Émise par</div><strong>{inv.companySnapshot.legalName}</strong><div className="small">{inv.companySnapshot.address} {inv.companySnapshot.city}</div></div>
        <div><div className="small muted">Client</div><strong>{cs.name}</strong><div className="small">{cs.code} · {cs.taxIds.map((t) => `${t.label} ${t.value}`).join(" · ")}</div><div className="small">{[cs.address, cs.city].filter(Boolean).join(", ")}</div></div>
        <div><div className="small muted">Date</div>{frDate(inv.issueDate)}</div>
        <div><div className="small muted">Paiement</div>{inv.paymentMethod || "—"}{inv.chequeBatch && <span className="muted"> · remise {inv.chequeBatch}</span>}</div>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Réf.</th><th>Désignation</th><th className="right">Qté</th><th className="right">PU TTC</th><th className="right">TVA</th><th className="right">Total TTC</th><th className="right">Total HT</th></tr></thead>
          <tbody>
            {inv.lines!.map((l) => (
              <tr key={l.id}><td>{l.reference}</td><td>{l.designation}</td><td className="right num">{formatQuantity(l.quantityMilli)}</td>
                <td className="right"><Money cents={l.unitPriceTtcCents} /></td><td className="right">{formatRate(l.vatRateBp)}</td><td className="right"><Money cents={l.totalTtcCents} /></td><td className="right muted"><Money cents={l.totalHtCents} /></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ alignItems: "flex-start", margin: "16px 0" }}>
        <div style={{ flex: 1 }}>{inv.notes && <><div className="small muted">Notes</div><p style={{ whiteSpace: "pre-wrap" }}>{inv.notes}</p></>}</div>
        <div className="totals card">
          <div><span>Total HT</span><Money cents={inv.totalHtCents} label={cur} /></div>
          <div><span>TVA {formatRate(inv.vatRateBp)}</span><Money cents={inv.totalVatCents} label={cur} /></div>
          <div className="grand"><span>Total TTC</span><Money cents={inv.totalTtcCents} label={cur} /></div>
        </div>
      </div>

      <div className="card history">
        <h2>Historique</h2>
        <ul>
          {inv.history!.map((h) => (
            <li key={h.id}>
              <strong>{h.action === "CREATION" ? "Création" : "Modification"}</strong> · {frDateTime(h.createdAt)} · {h.userName} <span className="muted small">(version {h.version})</span>
              {h.changes.map((c, i) => (
                <div className="diff" key={i}><strong>{c.field}</strong><br /><span className="before">{c.before || "(vide)"}</span><br /><span className="after">{c.after || "(vide)"}</span></div>
              ))}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
