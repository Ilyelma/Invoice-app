// Import de produits depuis un fichier Excel (.xlsx) ou CSV : colonnes reconnues par leur intitulé.
import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { prisma } from "./db";
import { AppError } from "./errors";
import { productSchema } from "./catalog";
import { ttcFromHt } from "@/lib/money";
import { nextCode } from "@/lib/numbering";
import { getSettings } from "./settings";

type Field = "reference" | "designation" | "unit" | "ht" | "ttc" | "vat" | "category";
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/** Colonne → champ, d'après les mots de l'intitulé (le premier champ qui correspond l'emporte). */
export function mapHeader(header: string): Field | null {
  const h = norm(header);
  if (!h) return null;
  if (/\bttc\b/.test(h)) return "ttc";
  if (/\b(tva|taux|tax)/.test(h)) return "vat";
  if (/\b(ref|reference|code)\b/.test(h)) return "reference";
  if (/\b(unite|unit)\b/.test(h)) return "unit";
  if (/\b(categorie|category|famille|type)\b/.test(h)) return "category";
  if (/\b(ht|prix|tarif|montant|pu)\b/.test(h)) return "ht";
  if (/\b(designation|description|libelle|produit|article|nom|service)\b/.test(h)) return "designation";
  return null;
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("text" in v) return String(v.text);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}

/** "1 234,567" ou 1234.567 → nombre (null si illisible). */
function toNumber(v: ExcelJS.CellValue): number | null {
  const raw = typeof v === "object" && v && "result" in v ? v.result : v;
  if (typeof raw === "number") return raw;
  const s = cellText(raw as ExcelJS.CellValue).replace(/[\s\u00a0\u202f%]/g, "").replace(/(dh|mad|€)$/i, "").replace(",", ".");
  return s && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** Montant → centimes, arrondi au centime (demi supérieur) sans erreur de virgule flottante. */
const toCents = (n: number) => Math.round(Number((n * 100).toFixed(6)));

export type ImportReport = {
  columns: Record<string, string>; // intitulé → champ reconnu
  created: number; updated: number; categoriesCreated: string[];
  errors: { row: number; message: string }[];
  preview: { row: number; reference: string; designation: string; unitPriceTtcCents: number; vatRateBp: number; category: string; action: "création" | "mise à jour" }[];
};

export async function importProducts(file: File, dryRun: boolean): Promise<ImportReport> {
  const wb = new ExcelJS.Workbook();
  const name = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  if (name.endsWith(".csv")) {
    // CSV « français » (séparateur ;) ou standard (,)
    const text = buf.toString("utf8").replace(/^\uFEFF/, "");
    const delimiter = (text.split("\n")[0].match(/;/g)?.length ?? 0) > 0 ? ";" : ",";
    await wb.csv.read(Readable.from(text), { parserOptions: { delimiter } });
  } else if (name.endsWith(".xlsx")) {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } else {
    throw new AppError("Format non pris en charge : enregistrez le fichier en .xlsx ou .csv (les anciens .xls ne sont pas lus).");
  }
  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) throw new AppError("Le fichier ne contient aucune ligne de produit.");

  const columns: Record<string, string> = {};
  const colOf: Partial<Record<Field, number>> = {};
  ws.getRow(1).eachCell((cell, col) => {
    const h = cellText(cell.value);
    const f = mapHeader(h);
    if (f && colOf[f] === undefined) { colOf[f] = col; columns[h] = f; }
  });
  if (colOf.ht === undefined && colOf.ttc === undefined)
    throw new AppError("Aucune colonne de prix trouvée : nommez-la « Prix TTC » ou « Prix HT ».");
  if (colOf.reference === undefined && colOf.designation === undefined)
    throw new AppError("Il faut au moins une colonne « Référence » ou « Désignation ».");

  const rates = await prisma.taxRate.findMany();
  const defaultRate = (rates.find((r) => r.isDefault) ?? rates[0])?.rateBp;
  const knownRates = new Set(rates.map((r) => r.rateBp));
  const categories = new Map((await prisma.category.findMany()).map((c) => [norm(c.name), c]));
  const existing = new Map((await prisma.product.findMany({ select: { id: true, reference: true } })).map((p) => [p.reference, p.id]));
  // Références générées avec le préfixe des paramètres, après la plus haute existante
  const { productPrefix, productDigits } = await getSettings();
  const usedRefs = new Set(existing.keys());

  const report: ImportReport = { columns, created: 0, updated: 0, categoriesCreated: [], errors: [], preview: [] };
  const rows: { row: number; data: ReturnType<typeof productSchema.parse>; categoryName: string }[] = [];
  const seenRefs = new Set<string>();

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (f: Field) => (colOf[f] === undefined ? null : row.getCell(colOf[f]!).value);
    const reference0 = cellText(get("reference"));
    const designation = cellText(get("designation"));
    const ht = toNumber(get("ht"));
    const ttc = toNumber(get("ttc"));
    if (!reference0 && !designation && ht === null && ttc === null) continue; // ligne vide
    try {
      let vat = colOf.vat === undefined || cellText(get("vat")) === "" ? null : toNumber(get("vat"));
      if (vat !== null && vat > 0 && vat < 1) vat *= 100; // cellule au format pourcentage (0,2 = 20 %)
      const vatRateBp = vat === null ? defaultRate : Math.round(vat * 100);
      if (vatRateBp === undefined || !knownRates.has(vatRateBp))
        throw new Error(`taux de TVA ${vat} % absent des paramètres`);
      // Le TTC est la référence : repris tel quel ; un prix HT est converti en TTC.
      let unitPriceTtcCents: number;
      if (ttc !== null) unitPriceTtcCents = toCents(ttc);
      else if (ht !== null) unitPriceTtcCents = Number(ttcFromHt(toCents(ht), vatRateBp));
      else throw new Error("prix manquant");
      if (unitPriceTtcCents < 0) throw new Error("prix négatif");
      const reference = reference0 || nextCode(productPrefix, productDigits, usedRefs);
      usedRefs.add(reference);
      if (seenRefs.has(reference)) throw new Error(`référence ${reference} en double dans le fichier`);
      seenRefs.add(reference);
      const categoryName = cellText(get("category"));
      const data = productSchema.parse({ reference, designation, unit: cellText(get("unit")) || "u", unitPriceTtcCents, vatRateBp });
      rows.push({ row: r, data, categoryName });
      report.preview.push({ row: r, reference, designation, unitPriceTtcCents, vatRateBp, category: categoryName,
        action: existing.has(reference) ? "mise à jour" : "création" });
    } catch (e) {
      const msg = e instanceof Error && "issues" in e ? (e as unknown as { issues: { message: string }[] }).issues[0].message : (e as Error).message;
      report.errors.push({ row: r, message: msg });
    }
  }

  report.categoriesCreated = [...new Set(rows.map((x) => x.categoryName).filter((c) => c && !categories.has(norm(c))))];
  report.created = rows.filter((x) => !existing.has(x.data.reference)).length;
  report.updated = rows.length - report.created;
  if (dryRun) return report;

  await prisma.$transaction(async (tx) => {
    let pos = (await tx.category.aggregate({ _max: { position: true } }))._max.position ?? 0;
    for (const c of report.categoriesCreated) categories.set(norm(c), await tx.category.create({ data: { name: c, position: ++pos } }));
    for (const { data, categoryName } of rows) {
      const categoryId = categoryName ? categories.get(norm(categoryName))!.id : data.categoryId;
      await tx.product.upsert({ where: { reference: data.reference }, update: { ...data, categoryId }, create: { ...data, categoryId } });
    }
  }, { timeout: 60_000 });
  return report;
}
