-- Catégories de produits définies dans les paramètres (au lieu d'un texte libre),
-- statut « Payée » par défaut, désignation de produit facultative.

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- Reprise des catégories existantes (texte libre des produits)
INSERT INTO "Category" ("id", "name", "position")
SELECT gen_random_uuid()::text, c.name, (row_number() OVER (ORDER BY c.name))::int
FROM (SELECT DISTINCT btrim("category") AS name FROM "Product" WHERE btrim("category") <> '') c;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "categoryId" TEXT,
ALTER COLUMN "designation" SET DEFAULT '';

UPDATE "Product" p SET "categoryId" = c."id" FROM "Category" c WHERE c."name" = btrim(p."category");

ALTER TABLE "Product" DROP COLUMN "category";

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Invoice" ALTER COLUMN "status" SET DEFAULT 'PAYEE';
