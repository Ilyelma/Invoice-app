// Exports : PDF de facture, CSV / ZIP de l'archive, Excel de la déclaration, sauvegarde complète.
import ExcelJS from "exceljs";
import { zipSync } from "fflate";
import { prisma } from "./db";
import { AppError } from "./errors";
import { invoiceFilterSchema, invoiceWhere } from "./invoices";
import { getDeclaration } from "./declaration";
import { fromDate } from "./validation";
import { pdfFileName, renderInvoicePdf } from "@/pdf/invoice";
import { renderDeclarationPdf } from "@/pdf/declaration";
import { formatCents, formatRate } from "@/lib/money";

const STATUS = { NON_PAYEE: "Non payée", PAYEE: "Payée" } as const;

export async function invoicePdf(id: string) {
  const inv = await prisma.invoice.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, company: { select: { logo: true } } } });
  if (!inv) throw new AppError("Facture introuvable.", 404);
  // shortcut: le modèle « classique » lit le logo actuel de l'entreprise ; à figer si ce modèle sert un jour à de vraies factures.
  return { name: pdfFileName(inv.number), data: await renderInvoicePdf(inv, inv.company.logo ? Buffer.from(inv.company.logo) : null) };
}

function archiveQuery(raw: unknown) {
  const f = invoiceFilterSchema.parse(raw);
  return prisma.invoice.findMany({ where: invoiceWhere(f), orderBy: [{ issueDate: "asc" }, { number: "asc" }], include: { lines: { orderBy: { position: "asc" } } } });
}

/** CSV (séparateur « ; », décimales à virgule, BOM UTF-8 : s'ouvre directement dans Excel). */
export async function invoicesCsv(raw: unknown) {
  const rows = await archiveQuery(raw);
  // Un texte commençant par = + - @ serait lu comme une formule par Excel : préfixé d'une apostrophe.
  const esc = (raw: string) => {
    const v = /^[=+\-@\t\r]/.test(raw) && !/^-[\d\s.,]+$/.test(raw) ? "'" + raw : raw; // montants négatifs laissés tels quels
    return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const num = (c: bigint) => formatCents(c).replace(/\u202f/g, "");
  const lines = [
    ["Numéro", "Date", "Client", "Code client", "ICE client", "Total HT", "Taux TVA", "TVA", "Total TTC", "Devise", "Statut", "Mode de paiement", "Créée le"],
    ...rows.map((i) => {
      const c = i.clientSnapshot as { code: string; taxIds: { label: string; value: string }[] };
      return [i.number, fromDate(i.issueDate), i.clientName, c.code, c.taxIds.find((t) => t.label.toUpperCase() === "ICE")?.value ?? "",
        num(i.totalHtCents), formatRate(i.vatRateBp), num(i.totalVatCents), num(i.totalTtcCents), i.currencyLabel, STATUS[i.status], i.paymentMethod,
        i.createdAt.toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" })];
    }),
  ];
  return "\uFEFF" + lines.map((l) => l.map(esc).join(";")).join("\r\n");
}

// ~45 ms par PDF mesurés : 150 factures ≈ 7 s, sous la limite courte (~10 s) des fonctions gratuites.
const ZIP_MAX = 150;

export async function invoicesZip(raw: unknown) {
  const rows = await archiveQuery(raw);
  if (!rows.length) throw new AppError("Aucune facture pour ces critères.", 404);
  // shortcut: génération séquentielle en mémoire ; au-delà de quelques centaines, exporter par période plus courte.
  if (rows.length > ZIP_MAX) throw new AppError(`Trop de factures (${rows.length}) : réduisez la période (${ZIP_MAX} maximum).`);
  const logo = (await prisma.company.findUnique({ where: { id: rows[0].companyId }, select: { logo: true } }))?.logo;
  const files: Record<string, Uint8Array> = {};
  for (const inv of rows) files[pdfFileName(inv.number)] = await renderInvoicePdf(inv, logo ? Buffer.from(logo) : null);
  return zipSync(files, { level: 0 }); // les PDF sont déjà compressés
}

export async function declarationXlsx(raw: unknown, withCheck: boolean) {
  const decl = await getDeclaration(raw);
  const company = await prisma.company.findUniqueOrThrow({ where: { id: decl.companyId } });
  const rates = decl.totals.byRate.map((r) => r.vatRateBp);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Déclaration");
  const n = (c: bigint) => Number(c) / 100; // valeurs numériques (pas de texte) pour les calculs du comptable
  ws.addRow([`Déclaration ${company.name} — du ${decl.from} au ${decl.to}`]).font = { bold: true, size: 13 };
  if (decl.since) ws.addRow([`Factures pointées depuis le ${new Date(decl.since).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca" })}`]);
  ws.addRow([]);
  const head = ["Numéro", "Date", "Client", `Total HT (${company.currencyLabel})`, ...rates.map((r) => `TVA ${formatRate(r)}`), "Total TTC", "Statut",
    ...(withCheck ? ["Pointé", "Date de pointage", "Note", "Modifiée après pointage"] : [])];
  ws.addRow(head).font = { bold: true };
  for (const r of decl.rows) {
    ws.addRow([r.number, r.issueDate, r.clientName, n(r.htCents), ...rates.map((x) => (x === r.vatRateBp ? n(r.vatCents) : null)), n(r.ttcCents), STATUS[r.status],
      ...(withCheck ? [r.checked ? "Oui" : "Non", r.checkedAt, r.note, r.modifiedAfterCheck ? "Oui" : ""] : [])]);
  }
  // Export filtré (ou session de pointage) : total des seules factures exportées, sous les colonnes de TVA de la période
  if (decl.rows.length !== decl.totals.count) {
    const t = decl.shownTotals, vat = (x: number) => t.byRate.find((r) => r.vatRateBp === x)?.vatCents ?? 0n;
    ws.addRow([decl.since ? "Total session" : "Total exporté", null, `${t.count} factures`, n(t.htCents), ...rates.map((x) => n(vat(x))), n(t.ttcCents)]).font = { bold: true };
  }
  ws.addRow(["Total période", null, `${decl.totals.count} factures`, n(decl.totals.htCents), ...decl.totals.byRate.map((r) => n(r.vatCents)), n(decl.totals.ttcCents)]).font = { bold: true };
  ws.addRow([]);
  ws.addRow(["Récapitulatif TVA", "Factures", "", "Base HT", "TVA", "TTC"]).font = { bold: true };
  for (const r of decl.totals.byRate) ws.addRow([formatRate(r.vatRateBp), r.count, null, n(r.htCents), n(r.vatCents), n(r.ttcCents)]);
  ws.columns.forEach((c, i) => { c.width = i === 2 ? 34 : 16; });
  ws.eachRow((row) => row.eachCell((cell) => {
    if (typeof cell.value === "number") cell.numFmt = "#,##0.00";
    if (cell.value instanceof Date) cell.numFmt = "dd/mm/yyyy";
  }));
  return { name: `Declaration_${company.name}_${decl.from}_${decl.to}.xlsx`.replace(/\s+/g, "_"), data: Buffer.from(await wb.xlsx.writeBuffer()) };
}

export async function declarationPdf(raw: unknown, withCheck: boolean) {
  const decl = await getDeclaration(raw);
  const company = await prisma.company.findUniqueOrThrow({ where: { id: decl.companyId } });
  return { name: `Declaration_${company.name}_${decl.from}_${decl.to}.pdf`.replace(/\s+/g, "_"), data: await renderDeclarationPdf(decl, company.name, company.currencyLabel, withCheck) };
}

export const fileResponse = (data: Uint8Array | string, name: string, type: string, inline = false) =>
  new Response(typeof data === "string" ? data : new Uint8Array(data), {
    headers: { "content-type": type, "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`, "cache-control": "no-store" },
  });
