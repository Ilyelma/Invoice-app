// Déclaration pour le comptable : factures d'une période, totaux par taux, pointage bancaire.
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { isoDate, text, toDate } from "./validation";
import type { Actor } from "./invoices";

export const declarationSchema = z.object({
  companyId: z.string().min(1, "L'entreprise est obligatoire"),
  from: isoDate,
  to: isoDate,
  filter: z.enum(["toutes", "pointees", "non_pointees"]).default("toutes"),
});

export async function getDeclaration(raw: unknown) {
  const f = declarationSchema.parse(raw);
  if (f.from > f.to) throw new AppError("La date de début doit précéder la date de fin.");
  const invoices = await prisma.invoice.findMany({
    where: { companyId: f.companyId, issueDate: { gte: toDate(f.from), lte: toDate(f.to) } },
    orderBy: [{ issueDate: "asc" }, { number: "asc" }],
    include: { reconciliation: true },
  });

  const rows = invoices.map((i) => {
    const r = i.reconciliation;
    const checked = !!r?.checked;
    return {
      id: i.id, number: i.number, issueDate: i.issueDate, clientName: i.clientName, status: i.status,
      vatRateBp: i.vatRateBp, htCents: i.totalHtCents, vatCents: i.totalVatCents, ttcCents: i.totalTtcCents,
      checked, checkedAt: r?.checkedAt ?? null, checkedByName: r?.checkedByName ?? "", note: r?.note ?? "",
      modifiedAfterCheck: checked && r!.invoiceVersionAtCheck !== null && i.version > r!.invoiceVersionAtCheck,
    };
  });

  // Les totaux portent sur toute la période, quel que soit le filtre d'affichage.
  const byRate = new Map<number, { vatRateBp: number; htCents: bigint; vatCents: bigint; ttcCents: bigint; count: number }>();
  for (const r of rows) {
    const t = byRate.get(r.vatRateBp) ?? { vatRateBp: r.vatRateBp, htCents: 0n, vatCents: 0n, ttcCents: 0n, count: 0 };
    t.htCents += r.htCents; t.vatCents += r.vatCents; t.ttcCents += r.ttcCents; t.count++;
    byRate.set(r.vatRateBp, t);
  }
  const rates = [...byRate.values()].sort((a, b) => b.vatRateBp - a.vatRateBp);
  const sum = (k: "htCents" | "vatCents" | "ttcCents") => rates.reduce((s, r) => s + r[k], 0n);

  return {
    ...f,
    rows: rows.filter((r) => f.filter === "toutes" || (f.filter === "pointees") === r.checked),
    totals: { htCents: sum("htCents"), vatCents: sum("vatCents"), ttcCents: sum("ttcCents"), count: rows.length, byRate: rates },
    remainingToCheck: rows.filter((r) => !r.checked).length,
    modifiedAfterCheck: rows.filter((r) => r.modifiedAfterCheck).length,
  };
}

export const reconciliationSchema = z.object({
  checked: z.boolean().optional(),
  note: text(500).optional(),
});

/** Pointe / dépointe une facture et/ou modifie sa note. Re-pointer efface l'alerte « modifiée après pointage ». */
export async function setReconciliation(invoiceId: string, raw: unknown, actor: Actor) {
  const input = reconciliationSchema.parse(raw);
  const inv = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { version: true } });
  if (!inv) throw new AppError("Facture introuvable.", 404);
  const check = input.checked === undefined ? {} : input.checked
    ? { checked: true, checkedAt: new Date(), checkedById: actor.id, checkedByName: actor.name, invoiceVersionAtCheck: inv.version }
    : { checked: false, checkedAt: null, checkedById: null, checkedByName: "", invoiceVersionAtCheck: null };
  const data = { ...check, ...(input.note === undefined ? {} : { note: input.note }) };
  return prisma.reconciliation.upsert({ where: { invoiceId }, update: data, create: { invoiceId, ...data } });
}
