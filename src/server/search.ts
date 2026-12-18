// Recherche globale : factures de l'entreprise active et clients (communs).
import { prisma } from "./db";

export async function searchAll(companyId: string, q: string) {
  q = q.trim();
  if (q.length < 2) return { invoices: [], clients: [] };
  const contains = { contains: q, mode: "insensitive" as const };
  const [invoices, clients] = await Promise.all([
    prisma.invoice.findMany({
      where: { companyId, OR: [{ number: contains }, { clientName: contains }] },
      select: { id: true, number: true, issueDate: true, clientName: true, totalTtcCents: true, status: true },
      orderBy: { issueDate: "desc" }, take: 8,
    }),
    prisma.client.findMany({
      where: { OR: [{ name: contains }, { code: contains }] },
      select: { id: true, code: true, name: true, city: true }, orderBy: { name: "asc" }, take: 6,
    }),
  ]);
  return { invoices, clients };
}
