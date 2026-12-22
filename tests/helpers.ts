import { prisma } from "@/server/db";

export const actor = { id: null, name: "Test" };

/** Vide toutes les tables puis crée une entreprise, un client, deux produits et les taux. */
export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE "AppSettings","AuditLog","Expense","Reconciliation","InvoiceHistory","InvoiceLine","Invoice","NumberSequence",
    "Product","Category","Client","TaxRate","Company","Session","User" CASCADE`);
  await prisma.taxRate.createMany({ data: [{ label: "TVA 20 %", rateBp: 2000, isDefault: true }, { label: "TVA 10 %", rateBp: 1000 }] });
  const company = await prisma.company.create({
    data: { name: "ZK", legalName: "ZK SARL", template: "zkmaroc-v1", numberPrefix: "", numberSeparator: "_", seqDigits: 5,
      taxIds: [{ label: "ICE", value: "111" }] },
  });
  const client = await prisma.client.create({ data: { code: "C1", name: "Client Un", city: "Rabat", taxIds: [{ label: "ICE", value: "999" }] } });
  const client2 = await prisma.client.create({ data: { code: "C2", name: "Client Deux" } });
  const grue = await prisma.product.create({ data: { reference: "P1", designation: "Grue", unit: "jour", unitPriceTtcCents: 120_000, vatRateBp: 2000 } });
  const transport = await prisma.product.create({ data: { reference: "P2", designation: "Transport", unit: "voyage", unitPriceTtcCents: 55_000, vatRateBp: 1000 } });
  return { company, client, client2, grue, transport };
}
