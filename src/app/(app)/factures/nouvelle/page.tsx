"use client";
import { InvoiceForm } from "@/client/invoice-form";
import { useSession } from "@/client/session";

export default function NewInvoicePage() {
  const { company, canWrite } = useSession();
  if (!canWrite) return <p className="muted">Accès en lecture seule.</p>;
  return (
    <>
      <h1>Nouvelle facture</h1>
      {/* key : on repart d'un formulaire vierge si l'entreprise active change */}
      <InvoiceForm key={company.id} />
    </>
  );
}
