import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/server/db";
import { createInvoice, getInvoice, listInvoices, updateInvoice } from "@/server/invoices";
import { bulkProducts, deleteCategory, saveCategory, saveProduct } from "@/server/catalog";
import { importClients, importProducts, mapHeader, normalizeIce } from "@/server/import";
import { getDashboard } from "@/server/dashboard";
import { searchAll } from "@/server/search";
import { nextClientCode, nextProductReference, saveSettings } from "@/server/settings";
import { createTodo, listTodos, updateTodo } from "@/server/todos";
import { actor, resetDb } from "./helpers";

let ctx: Awaited<ReturnType<typeof resetDb>>;
beforeEach(async () => { ctx = await resetDb(); });
const base = (issueDate = "2026-03-10") => ({ companyId: ctx.company.id, clientId: ctx.client.id, issueDate });

async function xlsx(rows: (string | number | null)[][], name = "produits.xlsx") {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Feuille1");
  rows.forEach((r) => ws.addRow(r));
  return new File([new Uint8Array(await wb.xlsx.writeBuffer())], name);
}

describe("factures", () => {
  it("statut « Payée » par défaut", async () => {
    expect((await createInvoice({ ...base(), lines: [{ productId: ctx.grue.id, quantityMilli: 1000 }] }, actor)).status).toBe("PAYEE");
  });

  it("produit et ligne sans désignation acceptés si la référence est présente", async () => {
    const p = await saveProduct(null, { reference: "MO", designation: "", unitPriceTtcCents: 1200, vatRateBp: 2000 });
    const inv = await createInvoice({ ...base(), lines: [{ productId: p.id, quantityMilli: 2000 }] }, actor);
    expect((await getInvoice(inv.id)).lines[0]).toMatchObject({ reference: "MO", designation: "" });
    await expect(createInvoice({ ...base(), lines: [{ designation: "", reference: "", quantityMilli: 1000, unitPriceTtcCents: 1, vatRateBp: 2000 }] }, actor))
      .rejects.toThrow(/référence ou une désignation/);
    // modification (valeurs figées) : la ligne reste valide et l'historique affiche la référence
    const up = await updateInvoice(inv.id, { ...base(), number: inv.number, lines: [{ productId: p.id, reference: "MO", designation: "", unit: "u", quantityMilli: 3000, unitPriceTtcCents: 1200, vatRateBp: 2000 }] }, actor);
    expect(up.totalHtCents).toBe(3000n);
    expect(JSON.stringify((await getInvoice(inv.id)).history[0].changes)).toContain("MO — 3 u");
  });

  it("tri côté serveur sur toutes les pages", async () => {
    for (const [q, d] of [[3000, "2026-03-01"], [1000, "2026-03-02"], [2000, "2026-03-03"]] as const)
      await createInvoice({ ...base(d), lines: [{ productId: ctx.grue.id, quantityMilli: q }] }, actor);
    const asc = await listInvoices({ companyId: ctx.company.id, sort: "totalTtcCents", dir: "asc", perPage: 2 });
    expect(asc.items.map((i) => i.totalHtCents)).toEqual([100_000n, 200_000n]);
    const p2 = await listInvoices({ companyId: ctx.company.id, sort: "totalTtcCents", dir: "asc", perPage: 2, page: 2 });
    expect(p2.items.map((i) => i.totalHtCents)).toEqual([300_000n]);
    await expect(listInvoices({ companyId: ctx.company.id, sort: "companyId" })).rejects.toThrow();
  });
});

describe("catégories", () => {
  it("suppression refusée tant que des produits l'utilisent", async () => {
    const c = await saveCategory(null, { name: "Levage" });
    await saveProduct(ctx.grue.id, { reference: "P1", designation: "Grue", unitPriceTtcCents: 120_000, vatRateBp: 2000, categoryId: c.id });
    await expect(deleteCategory(c.id)).rejects.toThrow(/1 produit/);
    await expect(saveCategory(null, { name: "Levage" })).rejects.toThrow(/existe déjà/);
    await saveProduct(ctx.grue.id, { reference: "P1", designation: "Grue", unitPriceTtcCents: 120_000, vatRateBp: 2000, categoryId: null });
    await deleteCategory(c.id);
    expect(await prisma.category.count()).toBe(0);
  });
});

describe("calcul de lot", () => {
  it("met à jour les prix de plusieurs produits d'un coup", async () => {
    await bulkProducts({ action: "price", ids: [ctx.grue.id, ctx.transport.id], prices: [130_000, 60_050] }, actor);
    const ps = await prisma.product.findMany({ orderBy: { reference: "asc" } });
    expect(ps.map((p) => p.unitPriceTtcCents)).toEqual([130_000, 60_050]);
    await expect(bulkProducts({ action: "price", ids: [ctx.grue.id], prices: [] }, actor)).rejects.toThrow(/Un prix par produit/);
  });
});

describe("import Excel des produits", () => {
  it("reconnaît les intitulés", () => {
    expect(mapHeader("Référence")).toBe("reference");
    expect(mapHeader("Désignation")).toBe("designation");
    expect(mapHeader("Prix unitaire HT")).toBe("ht");
    expect(mapHeader("Prix TTC")).toBe("ttc");
    expect(mapHeader("Taux TVA")).toBe("vat");
    expect(mapHeader("Catégorie")).toBe("category");
    expect(mapHeader("Unité")).toBe("unit");
  });

  it("aperçu puis import : TTC → HT, TVA en %, références générées, erreurs par ligne", async () => {
    const file = await xlsx([
      ["Référence", "Désignation", "Unité", "Prix TTC", "TVA", "Catégorie"],
      ["P1", "Grue modifiée", "jour", 1440, 0.2, "Levage"], // met à jour P1 : TTC 1 440,00 enregistré tel quel
      [null, "Transport sable", "voyage", 110, 10, "Transport"], // référence générée
      [null, "Sans TVA connue", "u", 100, 14, null], // taux absent → erreur
      [null, null, null, null, null, null], // ligne vide ignorée
      ["X9", "", "u", 12.345, 20, "Levage"], // désignation vide acceptée ; 12,345 → 12,35 TTC
    ]);
    const preview = await importProducts(file, true);
    expect(preview).toMatchObject({ created: 2, updated: 1, categoriesCreated: ["Levage", "Transport"] });
    expect(preview.errors).toEqual([{ row: 4, message: "taux de TVA 14 % absent des paramètres" }]);
    expect(await prisma.product.count()).toBe(2); // rien d'écrit en aperçu

    const r = await importProducts(file, false);
    expect(r.created).toBe(2);
    const p1 = await prisma.product.findUniqueOrThrow({ where: { reference: "P1" }, include: { category: true } });
    expect(p1).toMatchObject({ designation: "Grue modifiée", unitPriceTtcCents: 144_000, vatRateBp: 2000 });
    expect(p1.category?.name).toBe("Levage");
    expect(await prisma.product.findUniqueOrThrow({ where: { reference: "P0003" } })).toMatchObject({ designation: "Transport sable", unitPriceTtcCents: 11_000, vatRateBp: 1000 });
    expect((await prisma.product.findUniqueOrThrow({ where: { reference: "X9" } })).unitPriceTtcCents).toBe(1235);
  });

  it("CSV avec séparateur ; et prix HT à virgule (converti en TTC)", async () => {
    const csv = "Ref;Désignation;Prix HT;TVA\nC1;Béton;1 250,50;20\n";
    const r = await importProducts(new File([csv], "p.csv"), false);
    expect(r).toMatchObject({ created: 1, errors: [] });
    expect((await prisma.product.findUniqueOrThrow({ where: { reference: "C1" } })).unitPriceTtcCents).toBe(150_060); // 1 250,50 + 20 %
  });

  it("refuse les anciens .xls", async () => {
    await expect(importProducts(new File(["x"], "a.xls"), true)).rejects.toThrow(/\.xlsx ou \.csv/);
  });
});

describe("tableau de bord et recherche", () => {
  it("bilan de la période, comparaison, impayées, meilleurs clients", async () => {
    await createInvoice({ ...base("2026-03-02"), lines: [{ productId: ctx.grue.id, quantityMilli: 1000 }] }, actor);
    await createInvoice({ ...base("2026-03-03"), status: "NON_PAYEE", clientId: ctx.client2.id, lines: [{ productId: ctx.grue.id, quantityMilli: 2000 }] }, actor);
    await createInvoice({ ...base("2026-02-20"), lines: [{ productId: ctx.grue.id, quantityMilli: 1000 }] }, actor);
    const d = await getDashboard({ companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31", prevFrom: "2026-02-01", prevTo: "2026-02-28" });
    expect(d.current).toMatchObject({ count: 2, htCents: 300_000n, vatCents: 60_000n, ttcCents: 360_000n,
      paid: { count: 1, ttcCents: 120_000n }, unpaid: { count: 1, ttcCents: 240_000n } });
    expect(d.previous).toMatchObject({ count: 1, ttcCents: 120_000n });
    expect(d.topClients[0]).toEqual({ clientName: "Client Deux", count: 1, ttcCents: 240_000n });
    expect(d.unpaid.map((i) => i.clientName)).toEqual(["Client Deux"]);
    expect(d.daily).toEqual([{ date: "2026-03-02", count: 1, ttcCents: 120_000n }, { date: "2026-03-03", count: 1, ttcCents: 240_000n }]);
  });

  it("trouve factures (par numéro ou client) et clients", async () => {
    await createInvoice({ ...base(), lines: [{ productId: ctx.grue.id, quantityMilli: 1000 }] }, actor);
    const r = await searchAll(ctx.company.id, "client un");
    expect(r.invoices.map((i) => i.number)).toEqual(["2026_00001"]);
    expect(r.clients.map((c) => c.code)).toEqual(["C1"]);
    expect((await searchAll(ctx.company.id, "00001")).invoices).toHaveLength(1);
    expect(await searchAll(ctx.company.id, "a")).toEqual({ invoices: [], clients: [] });
  });
});

describe("préfixes des codes", () => {
  it("valeurs par défaut, changement de préfixe, import", async () => {
    expect(await nextClientCode()).toBe("C00003"); // après C1 et C2
    expect(await nextProductReference()).toBe("P0003"); // P1, P2 existent
    await saveSettings({ clientPrefix: "CL-", clientDigits: 3, productPrefix: "ART", productDigits: 5 });
    expect(await nextClientCode()).toBe("CL-001");
    expect(await nextProductReference()).toBe("ART00001");
    const r = await importProducts(new File(["Désignation;Prix TTC\nSable;12\nGravier;15\n"], "p.csv"), false);
    expect(r.preview.map((p) => p.reference)).toEqual(["ART00001", "ART00002"]);
    expect(await nextProductReference()).toBe("ART00003");
    await expect(saveSettings({ clientPrefix: "C L", clientDigits: 3, productPrefix: "P", productDigits: 0 })).rejects.toThrow();
  });
});

describe("suppression d'une entreprise", () => {
  it("supprime ses factures et dépenses, garde les autres entreprises, refuse la dernière", async () => {
    const { deleteCompany } = await import("@/server/companies");
    await createInvoice({ ...base(), lines: [{ productId: ctx.grue.id, quantityMilli: 1000 }] }, actor);
    await prisma.expense.create({ data: { companyId: ctx.company.id, date: new Date("2026-12-01"), label: "x", amountCents: 100 } });
    await expect(deleteCompany(ctx.company.id, actor)).rejects.toThrow("dernière");
    const other = await prisma.company.create({ data: { name: "Autre", legalName: "Autre" } });
    await deleteCompany(ctx.company.id, actor);
    expect(await prisma.invoice.count()).toBe(0);
    expect(await prisma.invoiceLine.count()).toBe(0);
    expect(await prisma.expense.count()).toBe(0);
    expect((await prisma.company.findMany()).map((c) => c.id)).toEqual([other.id]);
    expect(await prisma.auditLog.count({ where: { action: "ENTREPRISE_SUPPRIMEE" } })).toBe(1);
  });
});

describe("import de clients", () => {
  const head = ["Numéro client", "Nom prénom ou raison sociale", "ICE", "ADRESSE", "Ville", "Téléphone", "Portable", "Site internet", "E-mail"];

  it("ICE : zéros de tête remis, notation scientifique refusée", () => {
    expect(normalizeIce(1234567000089)).toBe("001234567000089");
    expect(normalizeIce("001 234 567 000 089")).toBe("001234567000089");
    expect(() => normalizeIce("1,23457E+14")).toThrow(/scientifique/);
    expect(() => normalizeIce("1234567890123456")).toThrow(/15 chiffres/);
    expect(() => normalizeIce(null)).toThrow(/manquant/);
  });

  it("crée, met à jour un numéro existant et rejette les lignes incomplètes", async () => {
    const file = await xlsx([head,
      ["C1", "Client Un SARL", 1234567000089, "", "Casablanca", "0522", "0661", "www.un.ma", ""],
      ["C9", "Nouveau", "002345678000012", "1 rue X", "Fès", "", "", "", "contact@nouveau.ma"],
      ["C10", "", "002345678000012", "", "", "", "", "", ""],
      ["", "Sans numéro", "002345678000012", "", "", "", "", "", ""],
      ["C11", "Sans ICE", "", "", "", "", "", "", ""],
    ], "clients.xlsx");
    const preview = await importClients(file, true);
    expect(preview).toMatchObject({ created: 1, updated: 1 });
    expect(preview.errors.map((e) => e.row)).toEqual([4, 5, 6]);
    expect(await prisma.client.count()).toBe(2);

    await importClients(file, false);
    expect(await prisma.client.findUniqueOrThrow({ where: { code: "C1" } })).toMatchObject({
      name: "Client Un SARL", city: "Casablanca", phone: "0522 / 0661", notes: "Site internet : www.un.ma",
      taxIds: [{ label: "ICE", value: "001234567000089" }] });
    expect(await prisma.client.findUniqueOrThrow({ where: { code: "C9" } })).toMatchObject({ kind: "Professionnel", email: "contact@nouveau.ma", address: "1 rue X" });
  });

  it("CSV : l'ICE garde ses zéros, colonne obligatoire manquante signalée", async () => {
    const r = await importClients(new File(["Numéro client;Nom prénom ou raison sociale;ICE\nC5;Cinq;000123456000078\n"], "c.csv"), false);
    expect(r).toMatchObject({ created: 1, errors: [] });
    expect((await prisma.client.findUniqueOrThrow({ where: { code: "C5" } })).taxIds).toEqual([{ label: "ICE", value: "000123456000078" }]);
    await expect(importClients(new File(["Code;Nom\nC6;Six\n"], "c.csv"), true)).rejects.toThrow(/ICE/);
  });
});

describe("factures à faire", () => {
  it("ajout, modification et mode de paiement contrôlé", async () => {
    const row = { date: "2026-12-27", amountCents: 150_000, designation: "Grue 2 jours", clientName: "Client Un", companyId: ctx.company.id, paymentMethod: "Chèque Tijari" };
    const t = await createTodo(row);
    expect(t.done).toBe(false);
    await updateTodo(t.id, { ...row, done: true });
    expect((await listTodos())[0]).toMatchObject({ done: true, amountCents: 150_000n });
    await expect(createTodo({ ...row, paymentMethod: "Espèces" })).rejects.toThrow();
    await expect(createTodo({ ...row, clientName: " " })).rejects.toThrow();
  });
});
