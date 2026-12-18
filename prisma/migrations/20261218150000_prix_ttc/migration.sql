-- Le prix de référence devient le TTC (saisi et enregistré) ; le HT et la TVA s'en déduisent.
-- Les totaux des factures existantes ne sont PAS recalculés (prix figés).

-- Produits : prix TTC = HT + TVA arrondie au centime (demi supérieur), puis suppression du HT.
ALTER TABLE "Product" ADD COLUMN "unitPriceTtcCents" INTEGER;
UPDATE "Product" SET "unitPriceTtcCents" = "unitPriceHtCents" + (("unitPriceHtCents"::bigint * "vatRateBp" + 5000) / 10000)::int;
ALTER TABLE "Product" ALTER COLUMN "unitPriceTtcCents" SET NOT NULL;
ALTER TABLE "Product" DROP COLUMN "unitPriceHtCents";

-- Lignes de facture : on ajoute le PU TTC et le total TTC de ligne, le HT existant est conservé.
ALTER TABLE "InvoiceLine" ADD COLUMN "unitPriceTtcCents" INTEGER, ADD COLUMN "totalTtcCents" BIGINT;
UPDATE "InvoiceLine" SET "unitPriceTtcCents" = "unitPriceHtCents" + (("unitPriceHtCents"::bigint * "vatRateBp" + 5000) / 10000)::int;
UPDATE "InvoiceLine" SET "totalTtcCents" = ("quantityMilli"::bigint * "unitPriceTtcCents" + 500) / 1000;
ALTER TABLE "InvoiceLine" ALTER COLUMN "unitPriceTtcCents" SET NOT NULL, ALTER COLUMN "totalTtcCents" SET NOT NULL;
