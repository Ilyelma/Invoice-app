import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { unzipSync } from "fflate";
import { prisma } from "@/server/db";
import { createInvoice } from "@/server/invoices";
import { setReconciliation } from "@/server/declaration";
import { declarationXlsx, invoicePdf, invoicesCsv, invoicesZip } from "@/server/exports";
import { exportBackup, restoreBackup } from "@/server/backup";
import { actor, resetDb } from "./helpers";

let ctx: Awaited<ReturnType<typeof resetDb>>;
beforeEach(async () => {
  ctx = await resetDb();
  await prisma.user.create({ data: { login: "admin", name: "Admin", role: "ADMIN", passwordHash: "x" } });
});
const make = (issueDate: string, q = 1500) =>
  createInvoice({ companyId: ctx.company.id, clientId: ctx.client.id, issueDate, lines: [{ productId: ctx.grue.id, quantityMilli: q }] }, actor);

describe("exports", () => {
  it("PDF du modèle ZK MAROC, identique à chaque génération", async () => {
    const inv = await make("2026-05-02");
    const a = await invoicePdf(inv.id);
    expect(a.name).toBe("Facture_2026_00001.pdf");
    expect(a.data.subarray(0, 4).toString()).toBe("%PDF");
    // Le produit, le client et l'entreprise changent : le PDF régénéré est identique octet pour octet.
    await prisma.product.update({ where: { id: ctx.grue.id }, data: { unitPriceTtcCents: 1, designation: "Autre" } });
    await prisma.client.update({ where: { id: ctx.client.id }, data: { name: "Autre client" } });
    await prisma.company.update({ where: { id: ctx.company.id }, data: { address: "Ailleurs" } });
    expect((await invoicePdf(inv.id)).data.equals(a.data)).toBe(true);
  });

  it("CSV de la période (montants à virgule, séparateur ;)", async () => {
    await make("2026-05-02");
    await make("2026-06-10");
    const csv = await invoicesCsv({ companyId: ctx.company.id, from: "2026-05-01", to: "2026-05-31" });
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^2026_00001;2026-05-02;Client Un;C1;999;1500,00;20 %;300,00;1800,00;DH;Payée;;\d\d\/\d\d\/\d{4} \d\d:\d\d$/);
  });

  it("ZIP des PDF de la période", async () => {
    await make("2026-05-02");
    await make("2026-05-03");
    const files = unzipSync(await invoicesZip({ companyId: ctx.company.id, from: "2026-05-01", to: "2026-05-31" }));
    expect(Object.keys(files).sort()).toEqual(["Facture_2026_00001.pdf", "Facture_2026_00002.pdf"]);
  });

  it("Excel de la déclaration : montants numériques et totaux", async () => {
    await make("2026-05-02", 1000);
    await make("2026-05-03", 2000);
    const { data } = await declarationXlsx({ companyId: ctx.company.id, from: "2026-05-01", to: "2026-05-31", pointage: "1" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(data).buffer);
    const ws = wb.getWorksheet("Déclaration")!;
    const total = ws.getRows(1, ws.rowCount)!.find((r) => String(r.getCell(1).value).startsWith("Total période"))!;
    expect(total.getCell(4).value).toBe(3000); // HT
    expect(total.getCell(5).value).toBe(600); // TVA 20 %
    expect(total.getCell(6).value).toBe(3600); // TTC
    expect(ws.getRow(3).values).toContain("Pointé");
  });

  it("Excel d'une session de pointage : seulement les factures pointées depuis, avec leur total", async () => {
    await make("2026-05-02", 1000);
    const b = await make("2026-05-03", 2000);
    const since = new Date(Date.now() - 1000).toISOString();
    await setReconciliation(b.id, { checked: true }, actor);
    const { data } = await declarationXlsx({ companyId: ctx.company.id, from: "2026-05-01", to: "2026-05-31", since, pointage: "1" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(data).buffer);
    const rows = wb.getWorksheet("Déclaration")!.getRows(1, 50)!.map((r) => r.getCell(1).value);
    expect(rows).toContain(b.number);
    expect(rows.filter((v) => typeof v === "string" && /^2026_/.test(v))).toHaveLength(1);
    const ws = wb.getWorksheet("Déclaration")!;
    const total = ws.getRows(1, ws.rowCount)!.find((r) => String(r.getCell(1).value).startsWith("Total session"))!;
    expect(total.getCell(6).value).toBe(2400);
  });
});

describe("export de la déclaration au choix", () => {
  it("colonnes choisies dans l'ordre, tri, et sans récapitulatif", async () => {
    await make("2026-05-02", 1000);
    await make("2026-05-03", 2000);
    const { data } = await declarationXlsx({ companyId: ctx.company.id, from: "2026-05-01", to: "2026-05-31", cols: "ttc,number,inconnue", recap: "0", sort: "ttc", dir: "desc" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(data).buffer);
    const vals = wb.getWorksheet("Déclaration")!.getRows(1, 20)!.map((r) => (r.values as unknown[]).slice(1));
    const head = vals.findIndex((v) => v[0] === "Total TTC");
    expect(vals[head]).toEqual(["Total TTC", "Numéro"]);
    expect(vals[head + 1]).toEqual([2400, "2026_00002"]); // tri TTC décroissant
    expect(vals[head + 2]).toEqual([1200, "2026_00001"]);
    expect(vals.flat()).not.toContain("Récapitulatif TVA");
  });
});

describe("sauvegarde", () => {
  it("export puis restauration à l'identique", async () => {
    const inv = await make("2026-05-02");
    await prisma.company.update({ where: { id: ctx.company.id }, data: { logo: Buffer.from([1, 2, 3]), logoMime: "image/png" } });
    const json = await exportBackup();
    await make("2026-05-03"); // donnée postérieure, effacée par la restauration
    await restoreBackup(json);
    const all = await prisma.invoice.findMany({ include: { lines: true } });
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: inv.id, number: "2026_00001", totalTtcCents: 180_000n });
    expect(all[0].lines[0].totalHtCents).toBe(150_000n);
    expect(Buffer.from((await prisma.company.findFirstOrThrow()).logo!)).toEqual(Buffer.from([1, 2, 3]));
  });

  it("refuse un fichier qui n'est pas une sauvegarde", async () => {
    await expect(restoreBackup('{"foo":1}')).rejects.toThrow(/pas une sauvegarde/);
    await expect(restoreBackup("pas du json")).rejects.toThrow(/illisible/);
  });
});
