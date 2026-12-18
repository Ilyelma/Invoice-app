-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('NON_PAYEE', 'PAYEE');

-- DropForeignKey
ALTER TABLE "InvoicePdf" DROP CONSTRAINT "InvoicePdf_invoiceId_fkey";

-- AlterTable
ALTER TABLE "Company" DROP COLUMN "numberFormat",
DROP COLUMN "seqResetYearly",
ADD COLUMN     "numberPrefix" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "numberSeparator" TEXT NOT NULL DEFAULT '_',
ALTER COLUMN "template" SET DEFAULT 'classique-v1',
ALTER COLUMN "seqDigits" SET DEFAULT 5;

-- AlterTable
ALTER TABLE "Invoice" DROP COLUMN "purgedAt",
DROP COLUMN "vatBreakdown",
ADD COLUMN     "clientName" TEXT NOT NULL,
ADD COLUMN     "vatRateBp" INTEGER NOT NULL,
DROP COLUMN "status",
ADD COLUMN     "status" "InvoiceStatus" NOT NULL DEFAULT 'NON_PAYEE';

-- AlterTable
ALTER TABLE "InvoiceLine" DROP COLUMN "discountType",
DROP COLUMN "discountValue",
DROP COLUMN "totalTtcCents",
DROP COLUMN "totalVatCents";

-- AlterTable
ALTER TABLE "NumberSequence" ADD COLUMN     "startValue" INTEGER NOT NULL DEFAULT 1;

-- DropTable
DROP TABLE "InvoicePdf";

-- DropEnum
DROP TYPE "DiscountType";

-- CreateIndex
CREATE INDEX "Invoice_companyId_clientName_idx" ON "Invoice"("companyId", "clientName");

