-- Factures à faire : paiements reçus notés chaque jour, en attendant la facture.
CREATE TABLE "InvoiceTodo" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "designation" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceTodo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InvoiceTodo_done_date_idx" ON "InvoiceTodo"("done", "date");

ALTER TABLE "InvoiceTodo" ADD CONSTRAINT "InvoiceTodo_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
