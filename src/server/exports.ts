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
import { sortDeclarationRows } from "@/lib/declaration-sort";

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

// ── Déclaration : colonnes au choix (mêmes clés que le tableau à l'écran) et récapitulatif facultatif ──

type Decl = Awaited<ReturnType<typeof getDeclaration>>;
type DRow = Decl["rows"][number];
type DTotals = Decl["totals"];
type Cell = string | bigint | Date | null; // bigint = montant en centimes
export type DeclCol = { key: string; h: string; w: number; money?: boolean; value: (r: DRow) => Cell; total?: (t: DTotals) => bigint };

const COL_KEYS = ["tick", "number", "date", "client", "ht", "tva", "ttc", "status", "payment", "batch", "checkedAt", "note"];
const LEGACY = ["number", "date", "client", "ht", "tva", "ttc", "status"]; // ancien export sans ?cols=

/** ?cols=number,date,…&recap=0 ; sans cols : l'ancien export (avec ?pointage=1 pour le pointage). */
export function declarationExportOptions(q: Record<string, unknown>) {
  const asked = typeof q.cols === "string" ? q.cols.split(",").filter((k) => COL_KEYS.includes(k)) : [];
  const keys = asked.length ? asked : [...LEGACY, ...(q.pointage === "1" ? ["tick", "checkedAt", "note"] : [])];
  return { keys, recap: q.recap !== "0", sort: typeof q.sort === "string" ? q.sort : "", dir: q.dir === "desc" ? "desc" as const : "asc" as const };
}

export function declarationColumns(decl: Decl, keys: string[], currency: string): DeclCol[] {
  const vatOf = (t: DTotals, rate: number) => t.byRate.find((r) => r.vatRateBp === rate)?.vatCents ?? 0n;
  const all: Record<string, DeclCol[]> = {
    tick: [{ key: "tick", h: "Pointé", w: 55, value: (r) => (r.checked ? (r.modifiedAfterCheck ? "Oui (modifiée)" : "Oui") : "Non") }],
    number: [{ key: "number", h: "Numéro", w: 70, value: (r) => r.number }],
    date: [{ key: "date", h: "Date", w: 52, value: (r) => r.issueDate }],
    client: [{ key: "client", h: "Client", w: 140, value: (r) => r.clientName }],
    ht: [{ key: "ht", h: `Total HT (${currency})`, w: 70, money: true, value: (r) => r.htCents, total: (t) => t.htCents }],
    tva: decl.totals.byRate.map(({ vatRateBp: rate }) => ({ key: "tva", h: `TVA ${formatRate(rate)}`, w: 60, money: true,
      value: (r: DRow) => (r.vatRateBp === rate ? r.vatCents : null), total: (t: DTotals) => vatOf(t, rate) })),
    ttc: [{ key: "ttc", h: "Total TTC", w: 70, money: true, value: (r) => r.ttcCents, total: (t) => t.ttcCents }],
    status: [{ key: "status", h: "Statut", w: 55, value: (r) => STATUS[r.status] }],
    payment: [{ key: "payment", h: "Paiement", w: 55, value: (r) => r.paymentMethod }],
    batch: [{ key: "batch", h: "Remise", w: 50, value: (r) => r.chequeBatch }],
    checkedAt: [{ key: "checkedAt", h: "Date de pointage", w: 60, value: (r) => r.checkedAt }],
    note: [{ key: "note", h: "Note", w: 120, value: (r) => r.note }],
  };
  return keys.flatMap((k) => all[k] ?? []);
}

/** Lignes de total : libellé dans la première colonne (si ce n'est pas un montant), montants sous leurs colonnes. */
export function declarationTotalRows(decl: Decl) {
  const rows: { label: string; t: DTotals }[] = [];
  if (decl.rows.length !== decl.totals.count) rows.push({ label: `${decl.since ? "Total session" : "Total exporté"} (${decl.shownTotals.count} factures)`, t: decl.shownTotals });
  rows.push({ label: `Total période (${decl.totals.count} factures)`, t: decl.totals });
  return rows;
}

export async function declarationXlsx(raw: Record<string, unknown>) {
  const { keys, recap, sort, dir } = declarationExportOptions(raw);
  const d = await getDeclaration(raw);
  const decl = { ...d, rows: sortDeclarationRows(d.rows, sort, dir) };
  const company = await prisma.company.findUniqueOrThrow({ where: { id: decl.companyId } });
  const cols = declarationColumns(decl, keys, company.currencyLabel);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Déclaration");
  const n = (c: bigint) => Number(c) / 100; // valeurs numériques (pas de texte) pour les calculs du comptable
  const out = (v: Cell) => (typeof v === "bigint" ? n(v) : v);
  ws.addRow([`Déclaration ${company.name} — du ${decl.from} au ${decl.to}`]).font = { bold: true, size: 13 };
  if (decl.since) ws.addRow([`Factures pointées depuis le ${new Date(decl.since).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca" })}`]);
  ws.addRow([]);
  ws.addRow(cols.map((c) => c.h)).font = { bold: true };
  for (const r of decl.rows) ws.addRow(cols.map((c) => out(c.value(r))));
  for (const { label, t } of declarationTotalRows(decl)) {
    if (cols[0]?.total) ws.addRow([label]).font = { bold: true }; // un montant en 1re colonne : libellé sur sa propre ligne
    ws.addRow(cols.map((c, i) => (c.total ? n(c.total(t)) : i === 0 ? label : null))).font = { bold: true };
  }
  if (recap) {
    ws.addRow([]);
    ws.addRow(["Récapitulatif TVA", "Factures", "Base HT", "TVA", "TTC"]).font = { bold: true };
    for (const r of decl.totals.byRate) ws.addRow([formatRate(r.vatRateBp), r.count, n(r.htCents), n(r.vatCents), n(r.ttcCents)]);
  }
  ws.columns.forEach((c, i) => { c.width = cols[i]?.key === "client" || cols[i]?.key === "note" ? 34 : 18; });
  ws.eachRow((row) => row.eachCell((cell) => {
    if (typeof cell.value === "number") cell.numFmt = "#,##0.00";
    if (cell.value instanceof Date) cell.numFmt = "dd/mm/yyyy";
  }));
  return { name: `Declaration_${company.name}_${decl.from}_${decl.to}.xlsx`.replace(/\s+/g, "_"), data: Buffer.from(await wb.xlsx.writeBuffer()) };
}

export async function declarationPdf(raw: Record<string, unknown>) {
  const { keys, recap, sort, dir } = declarationExportOptions(raw);
  const d = await getDeclaration(raw);
  const decl = { ...d, rows: sortDeclarationRows(d.rows, sort, dir) };
  const company = await prisma.company.findUniqueOrThrow({ where: { id: decl.companyId } });
  const cols = declarationColumns(decl, keys, company.currencyLabel);
  return { name: `Declaration_${company.name}_${decl.from}_${decl.to}.pdf`.replace(/\s+/g, "_"),
    data: await renderDeclarationPdf(decl, company.name, company.currencyLabel, cols, declarationTotalRows(decl), recap) };
}

export const fileResponse = (data: Uint8Array | string, name: string, type: string, inline = false) =>
  new Response(typeof data === "string" ? data : new Uint8Array(data), {
    headers: { "content-type": type, "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`, "cache-control": "no-store" },
  });
