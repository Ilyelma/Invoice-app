"use client";
import { use } from "react";
import { api } from "@/client/api";
import { InvoiceForm } from "@/client/invoice-form";
import { useSession } from "@/client/session";
import { ErrorBox, useLoad } from "@/client/ui";
import type { Invoice } from "@/client/types";

export default function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { canWrite } = useSession();
  const { data, error } = useLoad(() => api<Invoice>(`/invoices/${id}`), [id]);
  if (!canWrite) return <p className="muted">Accès en lecture seule.</p>;
  return (
    <>
      <h1>Modifier la facture {data?.number}</h1>
      <ErrorBox error={error} />
      {data && (
        <>
          {data.reconciliation?.checked && <div className="alert alert-warn">Cette facture est déjà pointée : toute modification du contenu sera signalée dans la déclaration.</div>}
          <InvoiceForm invoice={data} />
        </>
      )}
    </>
  );
}
