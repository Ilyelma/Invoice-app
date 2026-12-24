// Déclaration pour le comptable : factures d'une période, totaux par taux, pointage bancaire.
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { cents, isoDate, required, text, toDate } from "./validation";
import type { Actor } from "./invoices";

export const declarationSchema = z.object({
  companyId: z.string().min(1, "L'entreprise est obligatoire"),
  from: isoDate,
  to: isoDate,
  filter: z.enum(["toutes", "pointees", "non_pointees"]).default("toutes"),
  since: z.iso.datetime({ error: "Début de session invalide" }).optional(), // session de pointage : seulement les factures pointées depuis
});

export async function getDeclaration(raw: unknown) {
  const f = declarationSchema.parse(raw);
  if (f.from > f.to) throw new AppError("La date de début doit précéder la date de fin.");
  const period = { companyId: f.companyId, issueDate: { gte: toDate(f.from), lte: toDate(f.to) } };
  const [invoices, expenses] = await Promise.all([
    prisma.invoice.findMany({ where: period, orderBy: [{ issueDate: "asc" }, { number: "asc" }], include: { reconciliation: true } }),
    prisma.expense.findMany({ where: { companyId: f.companyId, date: period.issueDate }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
  ]);

  const rows = invoices.map((i) => {
    const r = i.reconciliation;
    const checked = !!r?.checked;
    return {
      id: i.id, number: i.number, issueDate: i.issueDate, clientName: i.clientName, status: i.status,
      paymentMethod: i.paymentMethod, chequeBatch: i.chequeBatch,
      vatRateBp: i.vatRateBp, htCents: i.totalHtCents, vatCents: i.totalVatCents, ttcCents: i.totalTtcCents,
      checked, checkedAt: r?.checkedAt ?? null, checkedByName: r?.checkedByName ?? "", note: r?.note ?? "",
      modifiedAfterCheck: checked && r!.invoiceVersionAtCheck !== null && i.version > r!.invoiceVersionAtCheck,
    };
  });

  // Les totaux portent sur toute la période, quel que soit le filtre d'affichage.
  const totals = totalsOf(rows);
  const since = f.since ? new Date(f.since) : null;
  const shownRows = rows.filter((r) => (f.filter === "toutes" || (f.filter === "pointees") === r.checked) &&
    (!since || (r.checked && !!r.checkedAt && r.checkedAt >= since)));

  // Remises de chèques : total cumulé à retrouver tel quel sur le relevé.
  const byBatch = new Map<string, { chequeBatch: string; count: number; checked: number; ttcCents: bigint }>();
  for (const r of rows) {
    if (!r.chequeBatch) continue;
    const b = byBatch.get(r.chequeBatch) ?? { chequeBatch: r.chequeBatch, count: 0, checked: 0, ttcCents: 0n };
    b.count++; b.checked += r.checked ? 1 : 0; b.ttcCents += r.ttcCents;
    byBatch.set(r.chequeBatch, b);
  }

  return {
    ...f,
    rows: shownRows,
    totals,
    shownTotals: totalsOf(shownRows), // totaux des seules factures retenues (filtre ou session)
    remainingToCheck: rows.filter((r) => !r.checked).length,
    modifiedAfterCheck: rows.filter((r) => r.modifiedAfterCheck).length,
    chequeBatches: [...byBatch.values()],
    expenses,
    expensesTotalCents: expenses.reduce((s, e) => s + e.amountCents, 0n),
  };
}

function totalsOf(rows: { vatRateBp: number; htCents: bigint; vatCents: bigint; ttcCents: bigint }[]) {
  const byRate = new Map<number, { vatRateBp: number; htCents: bigint; vatCents: bigint; ttcCents: bigint; count: number }>();
  for (const r of rows) {
    const t = byRate.get(r.vatRateBp) ?? { vatRateBp: r.vatRateBp, htCents: 0n, vatCents: 0n, ttcCents: 0n, count: 0 };
    t.htCents += r.htCents; t.vatCents += r.vatCents; t.ttcCents += r.ttcCents; t.count++;
    byRate.set(r.vatRateBp, t);
  }
  const rates = [...byRate.values()].sort((a, b) => b.vatRateBp - a.vatRateBp);
  const sum = (k: "htCents" | "vatCents" | "ttcCents") => rates.reduce((s, r) => s + r[k], 0n);
  return { htCents: sum("htCents"), vatCents: sum("vatCents"), ttcCents: sum("ttcCents"), count: rows.length, byRate: rates };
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

// ── Dépenses relevées sur le relevé bancaire (saisie manuelle) ──────────────

export const expenseSchema = z.object({
  date: isoDate,
  label: required("Le nom du fournisseur", 200),
  amountCents: cents,
  note: text(500).default(""),
});

export async function createExpense(raw: unknown) {
  const { companyId, ...e } = expenseSchema.extend({ companyId: z.string().min(1, "L'entreprise est obligatoire") }).parse(raw);
  return prisma.expense.create({ data: { companyId, ...e, date: toDate(e.date), amountCents: BigInt(e.amountCents) } });
}

export async function updateExpense(id: string, raw: unknown) {
  const e = expenseSchema.parse(raw);
  if (!(await prisma.expense.findUnique({ where: { id }, select: { id: true } }))) throw new AppError("Dépense introuvable.", 404);
  return prisma.expense.update({ where: { id }, data: { ...e, date: toDate(e.date), amountCents: BigInt(e.amountCents) } });
}

export async function deleteExpense(id: string) {
  await prisma.expense.deleteMany({ where: { id } });
}
