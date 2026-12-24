import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { createInvoice, deleteInvoice, getInvoice, isNumberTaken, numberingInfo, setInvoiceStatus, setSequenceStart, updateInvoice } from "@/server/invoices";
import { createExpense, deleteExpense, getDeclaration, setReconciliation, updateExpense } from "@/server/declaration";
import { actor, resetDb } from "./helpers";

let ctx: Awaited<ReturnType<typeof resetDb>>;
beforeEach(async () => { ctx = await resetDb(); });

const base = () => ({ companyId: ctx.company.id, clientId: ctx.client.id, issueDate: "2026-03-10" });
const grueLine = (q = 2000) => ({ productId: ctx.grue.id, quantityMilli: q });
// En modification, l'interface renvoie toutes les valeurs figées de la ligne.
const frozenGrue = (q = 2000, more = {}) => ({ productId: ctx.grue.id, reference: "P1", designation: "Grue", unit: "jour", unitPriceTtcCents: 120_000, vatRateBp: 2000, quantityMilli: q, ...more });

describe("création", () => {
  it("calcule les totaux et attribue le premier numéro", async () => {
    const inv = await createInvoice({ ...base(), lines: [grueLine(2500)] }, actor);
    expect(inv.number).toBe("2026_00001");
    expect(inv.totalHtCents).toBe(250_000n);
    expect(inv.totalVatCents).toBe(50_000n);
    expect(inv.totalTtcCents).toBe(300_000n);
  });

  it("refuse deux taux de TVA dans la même facture", async () => {
    await expect(createInvoice({ ...base(), lines: [grueLine(), { productId: ctx.transport.id, quantityMilli: 1000 }] }, actor))
      .rejects.toThrow(/un seul taux de TVA/);
  });

  it("accepte une ligne libre sans produit", async () => {
    const inv = await createInvoice({ ...base(), lines: [{ designation: "Prestation", unit: "forfait", quantityMilli: 1000, unitPriceTtcCents: 14_814, vatRateBp: 2000 }] }, actor);
    expect(inv.totalHtCents).toBe(12_345n);
  });

  it("refuse un taux absent des paramètres", async () => {
    await expect(createInvoice({ ...base(), lines: [{ designation: "X", quantityMilli: 1000, unitPriceTtcCents: 1, vatRateBp: 1400 }] }, actor))
      .rejects.toThrow(/n'existe pas/);
  });
});

describe("snapshot des prix, du client et de l'entreprise", () => {
  it("modifier ou supprimer le produit, le client ou l'entreprise ne change pas la facture", async () => {
    const inv = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    const before = await getInvoice(inv.id);

    await prisma.product.update({ where: { id: ctx.grue.id }, data: { designation: "Grue XXL", unitPriceTtcCents: 999_999, vatRateBp: 1000, unit: "h" } });
    await prisma.client.update({ where: { id: ctx.client.id }, data: { name: "Nouveau nom", address: "Ailleurs" } });
    await prisma.company.update({ where: { id: ctx.company.id }, data: { legalName: "AUTRE SARL", address: "Nouvelle adresse" } });
    let after = await getInvoice(inv.id);
    expect(after.lines).toEqual(before.lines);
    expect(after.clientSnapshot).toEqual(before.clientSnapshot);
    expect(after.companySnapshot).toEqual(before.companySnapshot);
    expect(after.totalTtcCents).toBe(before.totalTtcCents);
    expect(after.lines[0]).toMatchObject({ designation: "Grue", unitPriceHtCents: 100_000, vatRateBp: 2000, unit: "jour" });

    await prisma.product.delete({ where: { id: ctx.grue.id } });
    await prisma.client.delete({ where: { id: ctx.client.id } });
    after = await getInvoice(inv.id);
    expect(after.lines[0]).toMatchObject({ designation: "Grue", unitPriceHtCents: 100_000, productId: null });
    expect(after.clientSnapshot).toMatchObject({ name: "Client Un", code: "C1" });
    expect(after.totalTtcCents).toBe(before.totalTtcCents);
  });

  it("modifier une facture n'affecte ni les autres factures ni le produit", async () => {
    const a = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    const b = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    await updateInvoice(a.id, { ...base(), number: a.number, lines: [frozenGrue(2000, { designation: "Grue modifiée", unitPriceTtcCents: 1 })] }, actor);
    expect((await getInvoice(b.id)).lines[0]).toMatchObject({ designation: "Grue", unitPriceHtCents: 100_000 });
    expect(await prisma.product.findUnique({ where: { id: ctx.grue.id } })).toMatchObject({ designation: "Grue", unitPriceTtcCents: 120_000 });
  });
});

describe("modification tracée", () => {
  it("recalcule les totaux et enregistre avant → après", async () => {
    const inv = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    const up = await updateInvoice(inv.id, { ...base(), clientId: ctx.client2.id, issueDate: "2026-03-11", number: inv.number, lines: [frozenGrue(3000)] }, { id: null, name: "Amie" });
    expect(up.totalHtCents).toBe(300_000n);
    expect(up.version).toBe(2);
    expect(up.clientName).toBe("Client Deux");
    const h = (await getInvoice(inv.id)).history[0];
    expect(h.userName).toBe("Amie");
    const fields = (h.changes as { field: string; before: string; after: string }[]);
    expect(fields.map((c) => c.field)).toEqual(expect.arrayContaining(["Date", "Client", "Lignes", "Total HT", "Total TTC"]));
    expect(fields.find((c) => c.field === "Date")).toEqual({ field: "Date", before: "2026-03-10", after: "2026-03-11" });
  });

  it("modifier la quantité d'une ancienne facture garde l'ancien prix, même si le produit a changé ou disparu", async () => {
    const inv = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    await prisma.product.update({ where: { id: ctx.grue.id }, data: { unitPriceTtcCents: 777_777, designation: "Grue 2027" } });
    const up = await updateInvoice(inv.id, { ...base(), number: inv.number, lines: [frozenGrue(5000)] }, actor);
    expect(up.totalHtCents).toBe(500_000n);
    expect((await getInvoice(inv.id)).lines[0]).toMatchObject({ designation: "Grue", unitPriceHtCents: 100_000 });
    // Une ligne incomplète n'est jamais complétée avec le produit actuel.
    await expect(updateInvoice(inv.id, { ...base(), number: inv.number, lines: [grueLine(5000)] }, actor)).rejects.toThrow(/obligatoire/);
    await prisma.product.delete({ where: { id: ctx.grue.id } });
    const again = await updateInvoice(inv.id, { ...base(), number: inv.number, lines: [frozenGrue(6000)] }, actor);
    expect(again.totalHtCents).toBe(600_000n);
    expect((await getInvoice(inv.id)).lines[0].productId).toBeNull();
  });

  it("garde la copie du client même s'il a été supprimé", async () => {
    const inv = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    await prisma.client.delete({ where: { id: ctx.client.id } });
    const up = await updateInvoice(inv.id, { ...base(), clientId: "", number: inv.number, lines: [frozenGrue(1000)] }, actor);
    expect(up.clientName).toBe("Client Un");
  });
});

describe("numérotation", () => {
  it("unicité (entreprise, numéro) garantie par la base", async () => {
    await createInvoice({ ...base(), number: "SPECIAL-1", lines: [grueLine()] }, actor);
    await expect(createInvoice({ ...base(), number: "SPECIAL-1", lines: [grueLine()] }, actor)).rejects.toThrow(/déjà attribué/);
    // Même en contournant le service, la base refuse le doublon.
    await expect(prisma.invoice.create({ data: { companyId: ctx.company.id, number: "SPECIAL-1", issueDate: new Date(), clientSnapshot: {},
      clientName: "x", companySnapshot: {}, currencyCode: "MAD", currencyLabel: "DH", vatRateBp: 2000, totalHtCents: 0n, totalVatCents: 0n, totalTtcCents: 0n } }))
      .rejects.toThrow(/Unique constraint/);
    expect(await isNumberTaken(ctx.company.id, "SPECIAL-1")).toBe(true);
    expect(await isNumberTaken(ctx.company.id, "SPECIAL-2")).toBe(false);
  });

  it("le même numéro est permis dans une autre entreprise", async () => {
    const other = await prisma.company.create({ data: { name: "B", legalName: "B" } });
    await createInvoice({ ...base(), number: "X-1", lines: [grueLine()] }, actor);
    await expect(createInvoice({ ...base(), companyId: other.id, number: "X-1", lines: [grueLine()] }, actor)).resolves.toBeTruthy();
  });

  it("double clic / accès concurrents : aucun doublon", async () => {
    const res = await Promise.allSettled(Array.from({ length: 5 }, () => createInvoice({ ...base(), lines: [grueLine()] }, actor)));
    expect(res.every((r) => r.status === "fulfilled")).toBe(true);
    const numbers = res.map((r) => (r as PromiseFulfilledResult<{ number: string }>).value.number);
    expect(new Set(numbers)).toEqual(new Set(["2026_00001", "2026_00002", "2026_00003", "2026_00004", "2026_00005"]));
  });

  it("une suppression libère le numéro, il est proposé en premier, et l'audit garde la trace", async () => {
    const invs = [];
    for (let i = 0; i < 4; i++) invs.push(await createInvoice({ ...base(), lines: [grueLine()] }, actor));
    await deleteInvoice(invs[1].id, actor);
    await deleteInvoice(invs[2].id, actor);
    const info = await numberingInfo(ctx.company.id, 2026);
    expect(info.free).toEqual(["2026_00002", "2026_00003"]);
    expect(info.suggestion).toBe("2026_00002");
    const reused = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    expect(reused.number).toBe("2026_00002");
    const audit = await prisma.auditLog.findMany({ where: { action: "FACTURE_SUPPRIMEE" } });
    expect(audit).toHaveLength(2);
    expect(audit[0].data).toMatchObject({ number: "2026_00002", totalTtcCents: "240000", issueDate: "2026-03-10" });
  });

  it("numéro manuel au format : fait avancer le compteur, crée des trous", async () => {
    await createInvoice({ ...base(), number: "2026_00005", lines: [grueLine()] }, actor);
    const info = await numberingInfo(ctx.company.id, 2026);
    expect(info.free).toEqual(["2026_00001", "2026_00002", "2026_00003", "2026_00004"]);
    expect(info.suggestion).toBe("2026_00001");
  });

  it("facture déplacée sur une autre année en gardant son numéro : le numéro reste pris", async () => {
    const a = await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    await updateInvoice(a.id, { ...base(), issueDate: "2027-01-02", number: a.number, lines: [frozenGrue()] }, actor);
    const info = await numberingInfo(ctx.company.id, 2026);
    expect(info.free).toEqual([]);
    expect(info.suggestion).toBe("2026_00003");
    expect((await createInvoice({ ...base(), lines: [grueLine()] }, actor)).number).toBe("2026_00003");
    // Numéro au format 2026 saisi sur une facture 2027 : pris aussi en compte
    await createInvoice({ ...base(), issueDate: "2027-02-01", number: "2026_00004", lines: [grueLine()] }, actor);
    expect((await createInvoice({ ...base(), lines: [grueLine()] }, actor)).number).toBe("2026_00005");
  });

  it("le compteur repart à 1 chaque année et respecte la valeur de départ", async () => {
    await createInvoice({ ...base(), lines: [grueLine()] }, actor);
    const y2027 = await createInvoice({ ...base(), issueDate: "2027-01-02", lines: [grueLine()] }, actor);
    expect(y2027.number).toBe("2027_00001");
    await setSequenceStart(ctx.company.id, 2028, 120);
    const y2028 = await createInvoice({ ...base(), issueDate: "2028-01-02", lines: [grueLine()] }, actor);
    expect(y2028.number).toBe("2028_00120");
    expect((await numberingInfo(ctx.company.id, 2028)).free).toEqual([]);
  });
});

describe("déclaration", () => {
  it("totaux par taux, pointage et alerte « modifiée après pointage »", async () => {
    const a = await createInvoice({ ...base(), lines: [grueLine(1000)] }, actor); // 1000 HT, 200 TVA
    const b = await createInvoice({ ...base(), lines: [{ productId: ctx.transport.id, quantityMilli: 3000 }] }, actor); // 1500 HT, 150 TVA
    await createInvoice({ ...base(), issueDate: "2026-04-01", lines: [grueLine()] }, actor); // hors période

    let d = await getDeclaration({ companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31" });
    expect(d.rows).toHaveLength(2);
    expect(d.totals).toMatchObject({ htCents: 250_000n, vatCents: 35_000n, ttcCents: 285_000n, count: 2 });
    expect(d.totals.byRate).toEqual([
      { vatRateBp: 2000, htCents: 100_000n, vatCents: 20_000n, ttcCents: 120_000n, count: 1 },
      { vatRateBp: 1000, htCents: 150_000n, vatCents: 15_000n, ttcCents: 165_000n, count: 1 },
    ]);
    expect(d.remainingToCheck).toBe(2);

    await setReconciliation(a.id, { checked: true, note: "VIR 123" }, actor);
    d = await getDeclaration({ companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31", filter: "pointees" });
    expect(d.rows.map((r) => r.number)).toEqual([a.number]);
    expect(d.rows[0]).toMatchObject({ checked: true, note: "VIR 123", modifiedAfterCheck: false });
    expect(d.remainingToCheck).toBe(1);
    expect(d.totals.count).toBe(2); // totaux de toute la période

    // Changer le statut ne déclenche pas l'alerte ; changer le contenu oui.
    await setInvoiceStatus(a.id, "PAYEE", actor);
    d = await getDeclaration({ companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31" });
    expect(d.rows.find((r) => r.id === a.id)!.modifiedAfterCheck).toBe(false);
    await updateInvoice(a.id, { ...base(), number: a.number, status: "PAYEE", lines: [frozenGrue(3000)] }, actor);
    d = await getDeclaration({ companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31" });
    expect(d.rows.find((r) => r.id === a.id)!.modifiedAfterCheck).toBe(true);
    expect(d.modifiedAfterCheck).toBe(1);

    // Re-pointer efface l'alerte
    await setReconciliation(a.id, { checked: true }, actor);
    d = await getDeclaration({ companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31", filter: "non_pointees" });
    expect(d.rows.map((r) => r.id)).toEqual([b.id]);
    expect(d.modifiedAfterCheck).toBe(0);
  });

  it("remises de chèques : total cumulé, et la remise ne déclenche pas l'alerte de pointage", async () => {
    const period = { companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31" };
    const a = await createInvoice({ ...base(), paymentMethod: "Chèque", chequeBatch: "R1", lines: [grueLine(1000)] }, actor); // 1200 TTC
    await createInvoice({ ...base(), paymentMethod: "Chèque", chequeBatch: "R1", lines: [grueLine(2000)] }, actor); // 2400 TTC
    await createInvoice({ ...base(), lines: [grueLine(1000)] }, actor); // sans remise
    await setReconciliation(a.id, { checked: true }, actor);
    let d = await getDeclaration(period);
    expect(d.chequeBatches).toEqual([{ chequeBatch: "R1", count: 2, checked: 1, ttcCents: 360_000n }]);

    await updateInvoice(a.id, { ...base(), number: a.number, paymentMethod: "Chèque", chequeBatch: "R2", lines: [frozenGrue(1000)] }, actor);
    d = await getDeclaration(period);
    expect(d.rows.find((r) => r.id === a.id)).toMatchObject({ chequeBatch: "R2", modifiedAfterCheck: false });
    expect((await getInvoice(a.id)).history[0].changes).toEqual([{ field: "Remise de chèques", before: "R1", after: "R2" }]);
  });

  it("dépenses saisies à la main : liste et total de la période", async () => {
    const e = await createExpense({ companyId: ctx.company.id, date: "2026-03-05", label: "Loyer", amountCents: 500_000 });
    await createExpense({ companyId: ctx.company.id, date: "2026-03-20", label: "Frais bancaires", amountCents: 1_550 });
    await createExpense({ companyId: ctx.company.id, date: "2026-04-01", label: "Hors période", amountCents: 1 });
    const period = { companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31" };
    let d = await getDeclaration(period);
    expect(d.expenses.map((x) => x.label)).toEqual(["Loyer", "Frais bancaires"]);
    expect(d.expensesTotalCents).toBe(501_550n);

    await updateExpense(e.id, { date: "2026-03-05", label: "Loyer mars", amountCents: 450_000 });
    await expect(createExpense({ companyId: ctx.company.id, date: "2026-03-05", label: " ", amountCents: 1 })).rejects.toThrow();
    d = await getDeclaration(period);
    expect(d.expensesTotalCents).toBe(451_550n);
    await deleteExpense(e.id);
    expect((await getDeclaration(period)).expenses).toHaveLength(1);
  });

  it("session de pointage : seulement les factures pointées depuis son début", async () => {
    const period = { companyId: ctx.company.id, from: "2026-03-01", to: "2026-03-31" };
    const a = await createInvoice({ ...base(), lines: [grueLine(1000)] }, actor);
    const b = await createInvoice({ ...base(), lines: [grueLine(2000)] }, actor);
    await createInvoice({ ...base(), lines: [grueLine(3000)] }, actor);
    await setReconciliation(a.id, { checked: true }, actor); // avant la session
    const since = new Date(Date.now() + 5).toISOString();
    await new Promise((r) => setTimeout(r, 10));
    await setReconciliation(b.id, { checked: true }, actor);
    const d = await getDeclaration({ ...period, since });
    expect(d.rows.map((r) => r.id)).toEqual([b.id]);
    expect(d.shownTotals).toMatchObject({ count: 1, ttcCents: 240_000n });
    expect(d.totals.count).toBe(3);
    await expect(getDeclaration({ ...period, since: "hier" })).rejects.toThrow();
  });
});
