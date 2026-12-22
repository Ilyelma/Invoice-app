// Tableau de bord : bilan d'une période (semaine ou mois, calculée par le navigateur) et de la précédente.
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { isoDate, toDate } from "./validation";

export const dashboardSchema = z.object({
  companyId: z.string().min(1, "L'entreprise est obligatoire"),
  from: isoDate, to: isoDate, prevFrom: isoDate, prevTo: isoDate,
});

async function totals(where: Prisma.InvoiceWhereInput) {
  // Une seule requête : les totaux de la période sont la somme des deux statuts.
  const byStatus = await prisma.invoice.groupBy({ by: ["status"], where, _count: true, _sum: { totalHtCents: true, totalVatCents: true, totalTtcCents: true } });
  const sum = (k: "totalHtCents" | "totalVatCents" | "totalTtcCents") => byStatus.reduce((t, b) => t + (b._sum[k] ?? 0n), 0n);
  const st = (s: "PAYEE" | "NON_PAYEE") => {
    const g = byStatus.find((b) => b.status === s);
    return { count: g?._count ?? 0, ttcCents: g?._sum.totalTtcCents ?? 0n };
  };
  return {
    count: byStatus.reduce((t, b) => t + b._count, 0), htCents: sum("totalHtCents"), vatCents: sum("totalVatCents"), ttcCents: sum("totalTtcCents"),
    paid: st("PAYEE"), unpaid: st("NON_PAYEE"),
  };
}

export async function getDashboard(raw: unknown) {
  const f = dashboardSchema.parse(raw);
  const period = (from: string, to: string): Prisma.InvoiceWhereInput => ({ companyId: f.companyId, issueDate: { gte: toDate(from), lte: toDate(to) } });
  const where = period(f.from, f.to);
  const [current, previous, topClients, latest, unpaid, daily] = await Promise.all([
    totals(where),
    totals(period(f.prevFrom, f.prevTo)),
    prisma.invoice.groupBy({ by: ["clientName"], where, _count: true, _sum: { totalTtcCents: true }, orderBy: { _sum: { totalTtcCents: "desc" } }, take: 5 }),
    prisma.invoice.findMany({ where, orderBy: [{ issueDate: "desc" }, { number: "desc" }], take: 8,
      select: { id: true, number: true, issueDate: true, clientName: true, totalTtcCents: true, status: true } }),
    // Impayées toutes périodes confondues, les plus anciennes d'abord
    prisma.invoice.findMany({ where: { companyId: f.companyId, status: "NON_PAYEE" }, orderBy: { issueDate: "asc" }, take: 8,
      select: { id: true, number: true, issueDate: true, clientName: true, totalTtcCents: true, status: true } }),
    prisma.invoice.groupBy({ by: ["issueDate"], where, _count: true, _sum: { totalTtcCents: true }, orderBy: { issueDate: "asc" } }),
  ]);
  return {
    current, previous,
    topClients: topClients.map((c) => ({ clientName: c.clientName, count: c._count, ttcCents: c._sum.totalTtcCents ?? 0n })),
    latest, unpaid,
    // TTC par jour de la période (jours sans facture absents : le navigateur les complète à 0)
    daily: daily.map((d) => ({ date: d.issueDate.toISOString().slice(0, 10), count: d._count, ttcCents: d._sum.totalTtcCents ?? 0n })),
  };
}
