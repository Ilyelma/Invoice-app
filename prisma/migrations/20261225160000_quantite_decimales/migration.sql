-- Quantités jusqu'à 6 décimales : les millièmes peuvent avoir 3 décimales. Les valeurs existantes ne changent pas.
ALTER TABLE "InvoiceLine" ALTER COLUMN "quantityMilli" SET DATA TYPE DOUBLE PRECISION;
