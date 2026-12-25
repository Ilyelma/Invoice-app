// Factures : création, modification tracée, suppression avec audit, numérotation.
//
// Règle critique (snapshot) : une facture copie les valeurs du produit, du client et de l'entreprise
// au moment où elle est enregistrée. Aucune lecture d'un prix « vivant » après coup.
import { Prisma, type Company, type InvoiceStatus } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "./db";
import { AppError, isUniqueViolation } from "./errors";
import { cents, isoDate, rateBp, text, toDate, fromDate } from "./validation";
import { invoiceTotals, htFromTtc, formatCents, formatQuantity, formatRate, type Totals } from "@/lib/money";
import { formatInvoiceNumber, freeSeqs, parseInvoiceSeq, suggestSeq } from "@/lib/numbering";

export type Actor = { id: string | null; name: string };

// ── Validation des entrées ──────────────────────────────────────────────────

const lineSchema = z.object({
  productId: z.string().nullish(),
  reference: text(50).optional(),
  designation: text(500).optional(),
  unit: text(20).optional(),
  quantityMilli: z.number({ error: "Quantité invalide" })
    .refine((q) => Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6, "Quantité : 6 décimales au maximum")
    .min(1, "La quantité doit être supérieure à 0").max(1_000_000_000, "Quantité trop élevée"),
  unitPriceTtcCents: cents.optional(), // prix de référence (le HT s'en déduit)
  vatRateBp: rateBp.optional(),
});

export const invoiceInputSchema = z.object({
  companyId: z.string().min(1, "L'entreprise est obligatoire"),
  clientId: z.string().default(""), // en modification, vide = garder le client figé (même s'il a été supprimé)
  issueDate: isoDate,
  number: text(50).optional(), // vide = numéro suggéré automatiquement
  status: z.enum(["NON_PAYEE", "PAYEE"]).optional(),
  paymentMethod: text(100).default(""),
  chequeBatch: text(50).default(""), // remise de chèques
  notes: text(2000).default(""),
  lines: z.array(lineSchema).min(1, "Ajoutez au moins une ligne").max(200, "200 lignes maximum"),
});
export type InvoiceInput = z.input<typeof invoiceInputSchema>;

// ── Snapshots ───────────────────────────────────────────────────────────────

export function companySnapshot(c: Company) {
  // shortcut: le logo du modèle générique n'est pas copié (les modèles d'entreprise embarquent leurs images) ; à copier si le modèle générique sert un jour.
  const { name, legalName, address, city, email, phone, taxIds, bankDetails, legalMentions, color, template, currencyCode, currencyLabel } = c;
  return { name, legalName, address, city, email, phone, taxIds, bankDetails, legalMentions, color, template, currencyCode, currencyLabel };
}

async function clientSnapshot(tx: Tx, clientId: string) {
  const c = await tx.client.findUnique({ where: { id: clientId } });
  if (!c) throw new AppError("Client introuvable.", 404);
  const { code, name, kind, taxIds, address, city, email, phone } = c;
  return { code, name, kind, taxIds, address, city, email, phone };
}

type ResolvedLine = {
  position: number; productId: string | null; reference: string; designation: string; unit: string;
  quantityMilli: number; unitPriceTtcCents: number; unitPriceHtCents: number; vatRateBp: number; totalTtcCents: bigint; totalHtCents: bigint;
};

/**
 * Complète chaque ligne avec les valeurs du produit (copie), puis vérifie la TVA unique.
 * `frozen` (modification) : aucune valeur n'est reprise du produit actuel, la ligne doit tout fournir.
 */
async function resolveLines(tx: Tx, lines: z.infer<typeof lineSchema>[], frozen = false): Promise<{ lines: ResolvedLine[]; vatRateBp: number; totals: Totals }> {
  const ids = [...new Set(lines.map((l) => l.productId).filter((x): x is string => !!x))];
  const products = new Map((await tx.product.findMany({ where: { id: { in: ids } } })).map((p) => [p.id, p]));
  const resolved = lines.map((l, i) => {
    const p = l.productId ? products.get(l.productId) : undefined;
    if (l.productId && !p && !frozen) throw new AppError(`Ligne ${i + 1} : produit introuvable.`, 404);
    const src = frozen ? undefined : p;
    const designation = l.designation || src?.designation || "";
    const reference = l.reference ?? src?.reference ?? "";
    const unitPriceTtcCents = l.unitPriceTtcCents ?? src?.unitPriceTtcCents;
    const vatRateBp = l.vatRateBp ?? src?.vatRateBp;
    if (!designation && !reference) throw new AppError(`Ligne ${i + 1} : une référence ou une désignation est obligatoire.`);
    if (unitPriceTtcCents === undefined) throw new AppError(`Ligne ${i + 1} : le prix unitaire TTC est obligatoire.`);
    if (vatRateBp === undefined) throw new AppError(`Ligne ${i + 1} : le taux de TVA est obligatoire.`);
    return {
      position: i + 1,
      productId: p?.id ?? null,
      reference,
      designation,
      unit: l.unit ?? src?.unit ?? "",
      quantityMilli: l.quantityMilli,
      unitPriceTtcCents,
      unitPriceHtCents: Number(htFromTtc(unitPriceTtcCents, vatRateBp)),
      vatRateBp,
      totalTtcCents: 0n,
      totalHtCents: 0n,
    };
  });
  const rates = [...new Set(resolved.map((l) => l.vatRateBp))];
  if (rates.length > 1)
    throw new AppError(`Une facture ne peut avoir qu'un seul taux de TVA (ici : ${rates.map(formatRate).join(" et ")}).`);
  const known = await tx.taxRate.findUnique({ where: { rateBp: rates[0] } });
  if (!known) throw new AppError(`Le taux de TVA ${formatRate(rates[0])} n'existe pas dans les paramètres.`);
  const totals = invoiceTotals(resolved, rates[0]);
  resolved.forEach((l, i) => Object.assign(l, totals.lines[i]));
  return { lines: resolved, vatRateBp: rates[0], totals };
}

// ── Numérotation ────────────────────────────────────────────────────────────

async function sequenceState(tx: Tx | typeof prisma, company: Company, year: number) {
  const period = String(year);
  // Numéros pris lus sur le texte du numéro (ce que la contrainte d'unicité protège),
  // pas sur la date : une facture « 2026_00001 » datée de 2027 occupe toujours ce numéro.
  const [seqRow, used] = await Promise.all([
    tx.numberSequence.findUnique({ where: { companyId_period: { companyId: company.id, period } } }),
    tx.invoice.findMany({ where: { companyId: company.id, number: { startsWith: `${company.numberPrefix}${year}${company.numberSeparator}` } }, select: { number: true } }),
  ]);
  return {
    period, startValue: seqRow?.startValue ?? 1, lastValue: seqRow?.lastValue ?? 0,
    used: used.map((u) => parseInvoiceSeq(company, year, u.number)).filter((n): n is number => n !== null),
  };
}

/** Numéros libres (trous) et suggestion pour une entreprise et une année. */
export async function numberingInfo(companyId: string, year: number) {
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new AppError("Entreprise introuvable.", 404);
  const s = await sequenceState(prisma, company, year);
  return {
    year,
    startValue: s.startValue,
    lastValue: s.lastValue,
    suggestion: formatInvoiceNumber(company, year, suggestSeq(s.startValue, s.lastValue, s.used)),
    free: freeSeqs(s.startValue, s.lastValue, s.used).map((n) => formatInvoiceNumber(company, year, n)),
  };
}

/** Change le premier numéro géré pour une année (ex. factures déjà émises hors application). */
export async function setSequenceStart(companyId: string, year: number, startValue: number) {
  if (!Number.isInteger(startValue) || startValue < 1) throw new AppError("Le numéro de départ doit être un entier ≥ 1.");
  await prisma.numberSequence.upsert({
    where: { companyId_period: { companyId, period: String(year) } },
    update: { startValue },
    create: { companyId, period: String(year), startValue },
  });
}

export async function isNumberTaken(companyId: string, number: string, excludeInvoiceId?: string) {
  const found = await prisma.invoice.findUnique({ where: { companyId_number: { companyId, number } }, select: { id: true } });
  return !!found && found.id !== excludeInvoiceId;
}

/** Fait avancer le compteur (jamais reculer) ; atomique face aux accès concurrents. */
async function bumpSequence(tx: Tx, companyId: string, period: string, seq: number) {
  await tx.$executeRaw`
    INSERT INTO "NumberSequence" ("companyId", "period", "lastValue") VALUES (${companyId}, ${period}, ${seq})
    ON CONFLICT ("companyId", "period") DO UPDATE SET "lastValue" = GREATEST("NumberSequence"."lastValue", EXCLUDED."lastValue")`;
}

const takenMessage = (n: string) => `Le numéro ${n} est déjà attribué à une autre facture de cette entreprise.`;

// ── Création ────────────────────────────────────────────────────────────────

export async function createInvoice(raw: InvoiceInput, actor: Actor) {
  const input = invoiceInputSchema.parse(raw);
  if (!input.clientId) throw new AppError("Le client est obligatoire.");
  const auto = !input.number;
  // Lectures faites en parallèle avant la transaction : la base est loin et chaque aller-retour compte.
  // Les erreurs gardent leur ordre d'origine (entreprise, lignes, client).
  const [c, r, cl] = await Promise.allSettled([
    prisma.company.findUnique({ where: { id: input.companyId } }),
    resolveLines(prisma, input.lines),
    clientSnapshot(prisma, input.clientId),
  ]);
  if (c.status === "rejected") throw c.reason;
  const company = c.value;
  if (!company) throw new AppError("Entreprise introuvable.", 404);
  if (r.status === "rejected") throw r.reason;
  if (cl.status === "rejected") throw cl.reason;
  const { lines, vatRateBp, totals } = r.value;
  const client = cl.value;
  // En numérotation automatique, un conflit concurrent (même suggestion) relance avec le numéro suivant.
  for (let attempt = 0; ; attempt++) {
    try {
      const year = toDate(input.issueDate).getUTCFullYear();
      let number = input.number!;
      if (auto) {
        const s = await sequenceState(prisma, company, year);
        number = formatInvoiceNumber(company, year, suggestSeq(s.startValue, s.lastValue, s.used));
      }
      const seq = parseInvoiceSeq(company, year, number);
      return await prisma.$transaction(async (tx) => {
        const invoice = await tx.invoice.create({
          data: {
            companyId: company.id, number, seq, seqPeriod: seq ? String(year) : null,
            issueDate: toDate(input.issueDate), status: input.status ?? "PAYEE",
            paymentMethod: input.paymentMethod, chequeBatch: input.chequeBatch, notes: input.notes,
            clientId: input.clientId, clientSnapshot: client, clientName: client.name,
            companySnapshot: companySnapshot(company),
            currencyCode: company.currencyCode, currencyLabel: company.currencyLabel,
            vatRateBp, totalHtCents: totals.htCents, totalVatCents: totals.vatCents, totalTtcCents: totals.ttcCents,
            lines: { create: lines },
            history: { create: { version: 1, action: "CREATION", userId: actor.id, userName: actor.name, changes: [] } },
          },
        });
        if (seq) await bumpSequence(tx, company.id, String(year), seq);
        return invoice;
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        if (auto && attempt < 10) continue;
        throw new AppError(takenMessage(input.number || "suggéré"), 409);
      }
      throw e;
    }
  }
}

// ── Modification tracée ─────────────────────────────────────────────────────

const STATUS_LABEL: Record<InvoiceStatus, string> = { NON_PAYEE: "Non payée", PAYEE: "Payée" };

const linesText = (ls: { reference: string; designation: string; quantityMilli: number; unit: string; unitPriceTtcCents: number; vatRateBp: number }[]) =>
  ls.map((l) => `${l.designation || l.reference || "—"} — ${formatQuantity(l.quantityMilli)} ${l.unit} × ${formatCents(l.unitPriceTtcCents)} TTC, TVA ${formatRate(l.vatRateBp)}`.replace(/\s+/g, " ")).join("\n");

export async function updateInvoice(id: string, raw: InvoiceInput, actor: Actor) {
  const input = invoiceInputSchema.parse(raw);
  if (!input.number) throw new AppError("Le numéro de facture est obligatoire.");
  try {
    return await prisma.$transaction(async (tx) => {
      const old = await tx.invoice.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, company: true } });
      if (!old) throw new AppError("Facture introuvable.", 404);
      if (input.companyId !== old.companyId) throw new AppError("Une facture ne peut pas changer d'entreprise.");
      const company = old.company;
      const year = toDate(input.issueDate).getUTCFullYear();
      const seq = parseInvoiceSeq(company, year, input.number!);
      const { lines, vatRateBp, totals } = await resolveLines(tx, input.lines, true);
      // Même client : on garde la copie d'origine. Nouveau client : nouvelle copie.
      const keepClient = !input.clientId || input.clientId === old.clientId;
      const client = keepClient ? (old.clientSnapshot as { name: string }) : await clientSnapshot(tx, input.clientId);

      const changes: { field: string; before: string; after: string }[] = [];
      const diff = (field: string, before: string, after: string) => { if (before !== after) changes.push({ field, before, after }); };
      diff("Numéro", old.number, input.number!);
      diff("Date", fromDate(old.issueDate), input.issueDate);
      diff("Client", old.clientName, client.name);
      diff("Statut", STATUS_LABEL[old.status], STATUS_LABEL[input.status ?? old.status]);
      diff("Mode de paiement", old.paymentMethod, input.paymentMethod);
      diff("Remise de chèques", old.chequeBatch, input.chequeBatch);
      diff("Notes", old.notes, input.notes);
      diff("Lignes", linesText(old.lines), linesText(lines));
      diff("Total HT", formatCents(old.totalHtCents), formatCents(totals.htCents));
      diff("TVA", formatCents(old.totalVatCents), formatCents(totals.vatCents));
      diff("Total TTC", formatCents(old.totalTtcCents), formatCents(totals.ttcCents));
      if (!changes.length) return old;

      // Le statut ou la remise seuls ne changent pas le contenu : pas de nouvelle version (pas d'alerte de pointage).
      const contentChanged = changes.some((c) => c.field !== "Statut" && c.field !== "Remise de chèques");
      const version = contentChanged ? old.version + 1 : old.version;
      await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      const invoice = await tx.invoice.update({
        where: { id },
        data: {
          number: input.number!, seq, seqPeriod: seq ? String(year) : null,
          issueDate: toDate(input.issueDate), status: input.status ?? old.status,
          paymentMethod: input.paymentMethod, chequeBatch: input.chequeBatch, notes: input.notes,
          clientId: keepClient ? old.clientId : input.clientId, clientSnapshot: client, clientName: client.name,
          vatRateBp, totalHtCents: totals.htCents, totalVatCents: totals.vatCents, totalTtcCents: totals.ttcCents,
          version,
          lines: { create: lines },
          history: { create: { version, action: "MODIFICATION", userId: actor.id, userName: actor.name, changes } },
        },
      });
      if (seq) await bumpSequence(tx, company.id, String(year), seq);
      return invoice;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError(takenMessage(input.number!), 409);
    throw e;
  }
}

export async function setInvoiceStatus(id: string, status: InvoiceStatus, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    const old = await tx.invoice.findUnique({ where: { id } });
    if (!old) throw new AppError("Facture introuvable.", 404);
    if (old.status === status) return old;
    return tx.invoice.update({
      where: { id },
      data: {
        status,
        history: { create: { version: old.version, action: "MODIFICATION", userId: actor.id, userName: actor.name,
          changes: [{ field: "Statut", before: STATUS_LABEL[old.status], after: STATUS_LABEL[status] }] } },
      },
    });
  });
}

// ── Suppression : libère le numéro, garde une trace ─────────────────────────

export async function deleteInvoice(id: string, actor: Actor) {
  await prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id } });
    if (!inv) throw new AppError("Facture introuvable.", 404);
    await tx.auditLog.create({
      data: {
        action: "FACTURE_SUPPRIMEE", companyId: inv.companyId, entity: "Invoice", entityId: inv.id,
        userId: actor.id, userName: actor.name,
        data: { number: inv.number, issueDate: fromDate(inv.issueDate), clientName: inv.clientName,
          totalHtCents: inv.totalHtCents.toString(), totalTtcCents: inv.totalTtcCents.toString() },
      },
    });
    await tx.invoice.delete({ where: { id } });
  });
}

// ── Lecture ─────────────────────────────────────────────────────────────────

export const invoiceFilterSchema = z.object({
  companyId: z.string().min(1, "L'entreprise est obligatoire"),
  from: isoDate.optional(),
  to: isoDate.optional(),
  clientId: z.string().optional(),
  q: text(100).optional(), // numéro ou nom du client
  status: z.enum(["NON_PAYEE", "PAYEE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(500).default(50),
  sort: z.enum(["number", "issueDate", "clientName", "totalHtCents", "totalVatCents", "totalTtcCents", "status", "paymentMethod", "createdAt"]).default("issueDate"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});

export function invoiceWhere(f: z.infer<typeof invoiceFilterSchema>): Prisma.InvoiceWhereInput {
  return {
    companyId: f.companyId,
    issueDate: { gte: f.from ? toDate(f.from) : undefined, lte: f.to ? toDate(f.to) : undefined },
    clientId: f.clientId || undefined,
    status: f.status,
    OR: f.q ? [
      { number: { contains: f.q, mode: "insensitive" } },
      { clientName: { contains: f.q, mode: "insensitive" } },
    ] : undefined,
  };
}

export async function listInvoices(raw: unknown) {
  const f = invoiceFilterSchema.parse(raw);
  const where = invoiceWhere(f);
  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where, orderBy: [{ [f.sort]: f.dir }, { number: f.dir }],
      skip: (f.page - 1) * f.perPage, take: f.perPage,
      include: { reconciliation: true },
    }),
    prisma.invoice.count({ where }),
  ]);
  return { items, total, page: f.page, perPage: f.perPage };
}

/** Remises de chèques déjà utilisées par l'entreprise (les plus récentes d'abord), pour les proposer à la saisie. */
export async function chequeBatches(companyId: string) {
  const rows = await prisma.invoice.groupBy({
    by: ["chequeBatch"], where: { companyId, chequeBatch: { not: "" } },
    _max: { issueDate: true }, orderBy: { _max: { issueDate: "desc" } }, take: 50,
  });
  return rows.map((r) => r.chequeBatch);
}

export async function getInvoice(id: string) {
  const inv = await prisma.invoice.findUnique({
    where: { id },
    include: { lines: { orderBy: { position: "asc" } }, history: { orderBy: { createdAt: "desc" } }, reconciliation: true },
  });
  if (!inv) throw new AppError("Facture introuvable.", 404);
  return inv;
}
