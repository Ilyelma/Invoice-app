"use client";
import { InvoiceList } from "@/client/invoice-list";

export default function ArchivePage() {
  return (
    <>
      <div className="page-head">
        <h1>Archive</h1>
        <span className="muted small">Factures telles qu'elles ont été enregistrées, prix figés · lecture seule</span>
      </div>
      <InvoiceList mode="archive" />
    </>
  );
}
