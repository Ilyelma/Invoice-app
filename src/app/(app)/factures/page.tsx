"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { InvoiceList } from "@/client/invoice-list";
import { useSession } from "@/client/session";

export default function InvoicesPage() {
  const { canWrite, company } = useSession();
  return (
    <>
      <div className="page-head">
        <h1>Factures</h1>
        <div className="spacer" />
        {canWrite && <Link className="btn" href="/factures/nouvelle"><Plus size={16} strokeWidth={1.5} aria-hidden />Nouvelle facture</Link>}
      </div>
      <Suspense><InvoiceList key={company.id} mode="factures" /></Suspense>
    </>
  );
}
