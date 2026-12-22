"use client";
import { api, qs } from "@/client/api";
import { Suspense } from "react";
import { InvoiceList } from "@/client/invoice-list";
import { useSession } from "@/client/session";
import { ErrorBox, Money, frDate, frDateTime, useLoad } from "@/client/ui";

export default function ArchivePage() {
  return (
    <>
      <div className="page-head">
        <h1>Archive</h1>
        <span className="muted small">Factures telles qu'elles ont été enregistrées, prix figés · lecture seule</span>
      </div>
      <Suspense><InvoiceList mode="archive" /></Suspense>
      <DeletedInvoices />
    </>
  );
}

type Deleted = { id: string; userName: string; createdAt: string; data: { number: string; issueDate: string; clientName: string; totalTtcCents: string } };

/** Journal des factures supprimées (numéros libérés), pour expliquer les trous au comptable. */
function DeletedInvoices() {
  const { company } = useSession();
  const { data, error } = useLoad(() => api<Deleted[]>("/audit" + qs({ companyId: company.id })), [company.id], `supprimees:${company.id}`);
  const rows = data?.filter((a) => (a as unknown as { action: string }).action === "FACTURE_SUPPRIMEE") ?? [];
  return (
    <section className="card" style={{ marginTop: 24 }}>
      <h2>Factures supprimées — {company.name}</h2>
      <ErrorBox error={error} />
      <table>
        <thead><tr><th>Numéro</th><th>Date facture</th><th>Client</th><th className="right">Total TTC</th><th>Supprimée le</th><th>Par</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}><td>{a.data.number}</td><td>{frDate(a.data.issueDate)}</td><td>{a.data.clientName}</td>
              <td className="right"><Money cents={Number(a.data.totalTtcCents)} /></td><td>{frDateTime(a.createdAt)}</td><td>{a.userName}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="muted">Aucune suppression.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
