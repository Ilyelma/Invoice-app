// Référentiels partagés : clients, produits, taux de TVA.
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { cents, rateBp, required, taxIds, text } from "./validation";
import type { Actor } from "./invoices";

const listSchema = z.object({ q: text(100).optional(), archived: z.enum(["0", "1", "all"]).default("0"), categoryId: z.string().optional() });
const archivedWhere = (a: string) => (a === "all" ? undefined : a === "1");

// ── Clients ──
export const clientSchema = z.object({
  code: required("Le code client", 30),
  name: required("Le nom", 200),
  kind: text(50).default(""),
  taxIds: taxIds.default([]),
  address: text(300).default(""),
  city: text(100).default(""),
  email: z.union([z.literal(""), z.email("E-mail invalide")]).default(""),
  phone: text(50).default(""),
  notes: text(1000).default(""),
  archived: z.boolean().default(false),
});

export async function listClients(raw: unknown) {
  const f = listSchema.parse(raw);
  return prisma.client.findMany({
    where: {
      archived: archivedWhere(f.archived),
      OR: f.q ? [{ name: { contains: f.q, mode: "insensitive" } }, { code: { contains: f.q, mode: "insensitive" } }] : undefined,
    },
    orderBy: { name: "asc" },
  });
}

export async function saveClient(id: string | null, raw: unknown) {
  const data = clientSchema.parse(raw);
  const clash = await prisma.client.findUnique({ where: { code: data.code } });
  if (clash && clash.id !== id) throw new AppError(`Le code client ${data.code} existe déjà.`, 409);
  return id ? prisma.client.update({ where: { id }, data }) : prisma.client.create({ data });
}

export async function deleteClient(id: string) {
  // Les factures gardent leur copie du client (clientId passe à null).
  await prisma.client.delete({ where: { id } });
}

// ── Produits (stock illimité) ──
export const productSchema = z.object({
  reference: required("La référence", 50),
  designation: text(500).default(""), // facultative : la référence suffit
  unit: text(20).default("u"),
  unitPriceTtcCents: cents, // prix de référence TTC
  vatRateBp: rateBp,
  categoryId: z.string().nullish().transform((v) => v || null),
  archived: z.boolean().default(false),
});

export async function listProducts(raw: unknown) {
  const f = listSchema.parse(raw);
  return prisma.product.findMany({
    where: {
      archived: archivedWhere(f.archived),
      categoryId: f.categoryId === "none" ? null : f.categoryId || undefined,
      OR: f.q ? [{ designation: { contains: f.q, mode: "insensitive" } }, { reference: { contains: f.q, mode: "insensitive" } }] : undefined,
    },
    include: { category: true },
    orderBy: [{ category: { position: "asc" } }, { reference: "asc" }],
  });
}

export async function saveProduct(id: string | null, raw: unknown) {
  const data = productSchema.parse(raw);
  if (!(await prisma.taxRate.findUnique({ where: { rateBp: data.vatRateBp } })))
    throw new AppError("Ce taux de TVA n'existe pas dans les paramètres.");
  if (data.categoryId && !(await prisma.category.findUnique({ where: { id: data.categoryId } })))
    throw new AppError("Catégorie introuvable.", 404);
  const clash = await prisma.product.findUnique({ where: { reference: data.reference } });
  if (clash && clash.id !== id) throw new AppError(`La référence ${data.reference} existe déjà.`, 409);
  return id ? prisma.product.update({ where: { id }, data }) : prisma.product.create({ data });
}

export async function deleteProduct(id: string, actor: Actor) {
  // Les lignes de facture gardent leur copie (productId passe à null).
  const p = await prisma.product.findUnique({ where: { id } });
  if (!p) throw new AppError("Produit introuvable.", 404);
  await prisma.$transaction([
    prisma.auditLog.create({ data: { action: "PRODUIT_SUPPRIME", entity: "Product", entityId: id, userId: actor.id, userName: actor.name,
      data: { reference: p.reference, designation: p.designation, unitPriceTtcCents: p.unitPriceTtcCents } } }),
    prisma.product.delete({ where: { id } }),
  ]);
}

// Actions groupées depuis la liste des produits (sélection multiple).
const bulkSchema = z.object({
  ids: z.array(z.string()).min(1, "Aucun produit sélectionné.").max(5000),
  action: z.enum(["delete", "category", "price"]),
  categoryId: z.string().nullable().optional(),
  prices: z.array(cents).optional(), // action "price" : nouveau prix TTC de chaque produit, dans l'ordre de ids
});

export async function bulkProducts(raw: unknown, actor: Actor) {
  const { ids, action, categoryId, prices } = bulkSchema.parse(raw);
  if (action === "price") {
    if (prices?.length !== ids.length) throw new AppError("Un prix par produit est attendu.");
    // Les factures déjà faites gardent leur prix figé : seul le prix de référence change.
    const r = await prisma.$transaction(ids.map((id, i) => prisma.product.updateMany({ where: { id }, data: { unitPriceTtcCents: prices[i] } })));
    return { count: r.reduce((s, x) => s + x.count, 0) };
  }
  if (action === "category") {
    if (categoryId && !(await prisma.category.findUnique({ where: { id: categoryId } })))
      throw new AppError("Catégorie introuvable.", 404);
    const r = await prisma.product.updateMany({ where: { id: { in: ids } }, data: { categoryId: categoryId ?? null } });
    return { count: r.count };
  }
  // Comme deleteProduct : les lignes de facture gardent leur copie (productId passe à null).
  const products = await prisma.product.findMany({ where: { id: { in: ids } } });
  await prisma.$transaction([
    prisma.auditLog.createMany({ data: products.map((p) => ({ action: "PRODUIT_SUPPRIME", entity: "Product", entityId: p.id, userId: actor.id, userName: actor.name,
      data: { reference: p.reference, designation: p.designation, unitPriceTtcCents: p.unitPriceTtcCents } })) }),
    prisma.product.deleteMany({ where: { id: { in: products.map((p) => p.id) } } }),
  ]);
  return { count: products.length };
}

// ── Taux de TVA ──
export const taxRateSchema = z.object({
  label: required("Le libellé", 50),
  rateBp,
  isDefault: z.boolean().default(false),
  active: z.boolean().default(true),
});

export const listTaxRates = () => prisma.taxRate.findMany({ orderBy: { rateBp: "desc" } });

export async function saveTaxRate(id: string | null, raw: unknown) {
  const data = taxRateSchema.parse(raw);
  const clash = await prisma.taxRate.findUnique({ where: { rateBp: data.rateBp } });
  if (clash && clash.id !== id) throw new AppError("Ce taux existe déjà.", 409);
  if (id) {
    const old = await prisma.taxRate.findUnique({ where: { id } });
    if (old && old.rateBp !== data.rateBp)
      throw new AppError("La valeur d'un taux existant ne peut pas changer : créez un nouveau taux et désactivez l'ancien.");
  }
  return prisma.$transaction(async (tx) => {
    if (data.isDefault) await tx.taxRate.updateMany({ data: { isDefault: false } });
    return id ? tx.taxRate.update({ where: { id }, data }) : tx.taxRate.create({ data });
  });
}

// ── Catégories de produits (définies dans les paramètres) ──
export const categorySchema = z.object({ name: required("Le nom", 100), position: z.number().int().min(0).default(0) });

export const listCategories = () =>
  prisma.category.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], include: { _count: { select: { products: true } } } });

export async function saveCategory(id: string | null, raw: unknown) {
  const data = categorySchema.parse(raw);
  const clash = await prisma.category.findUnique({ where: { name: data.name } });
  if (clash && clash.id !== id) throw new AppError(`La catégorie « ${data.name} » existe déjà.`, 409);
  if (id) return prisma.category.update({ where: { id }, data });
  const last = await prisma.category.aggregate({ _max: { position: true } });
  return prisma.category.create({ data: { ...data, position: (last._max.position ?? 0) + 1 } });
}

/** Refusée si des produits l'utilisent : il faut d'abord les déplacer. */
export async function deleteCategory(id: string) {
  const n = await prisma.product.count({ where: { categoryId: id } });
  if (n) throw new AppError(`Impossible de supprimer : ${n} produit(s) utilisent cette catégorie. Changez d'abord leur catégorie.`, 409);
  await prisma.category.delete({ where: { id } });
}
