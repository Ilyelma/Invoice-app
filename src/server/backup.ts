// Sauvegarde complète de la base en JSON, et restauration (remplace tout).
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { forgetSessions } from "./auth";

// Ordre d'insertion (parents d'abord). Les sessions ne sont pas sauvegardées.
const TABLES = ["appSettings", "user", "company", "numberSequence", "taxRate", "client", "category", "product", "invoice", "invoiceLine", "invoiceHistory", "reconciliation", "expense", "auditLog"] as const;
type Table = (typeof TABLES)[number];
const BIGINT: Partial<Record<Table, string[]>> = { invoice: ["totalHtCents", "totalVatCents", "totalTtcCents"], invoiceLine: ["totalHtCents"], expense: ["amountCents"] };
const BYTES: Partial<Record<Table, string[]>> = { company: ["logo"] };

async function schemaVersion() {
  const r = await prisma.$queryRaw<{ migration_name: string }[]>`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1`;
  return r[0]?.migration_name ?? "";
}

export async function exportBackup() {
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) tables[t] = await (prisma[t] as unknown as { findMany: () => Promise<unknown[]> }).findMany();
  const json = JSON.stringify({ format: "facturation-sauvegarde", schemaVersion: await schemaVersion(), exportedAt: new Date().toISOString(), tables },
    (_k, v) => (typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString("base64") : v));
  return json;
}

const backupSchema = z.object({
  format: z.literal("facturation-sauvegarde", { error: "Ce fichier n'est pas une sauvegarde de cette application." }),
  schemaVersion: z.string(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export async function restoreBackup(text: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new AppError("Fichier JSON illisible."); }
  // Les objets Buffer sérialisés par JSON.stringify ({ type: "Buffer", data }) sont aussi acceptés.
  const b = backupSchema.parse(parsed);
  const current = await schemaVersion();
  if (b.schemaVersion !== current)
    throw new AppError(`Sauvegarde d'une autre version de la base (${b.schemaVersion || "inconnue"}, attendue ${current}). Restauration impossible.`);
  if (!b.tables.user?.some((u) => u.role === "ADMIN" && u.active !== false))
    throw new AppError("La sauvegarde ne contient aucun administrateur actif : restauration refusée.");

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`TRUNCATE "AppSettings","AuditLog","Expense","Reconciliation","InvoiceHistory","InvoiceLine","Invoice","NumberSequence","Product","Category","Client","TaxRate","Company","Session","User" CASCADE`);
    for (const t of TABLES) {
      const rows = (b.tables[t] ?? []).map((row) => {
        const r = { ...row };
        for (const k of BIGINT[t] ?? []) r[k] = BigInt(r[k] as string);
        for (const k of BYTES[t] ?? []) if (r[k] != null) r[k] = Buffer.from(r[k] as string, "base64");
        return r;
      });
      if (rows.length) await (tx[t] as unknown as { createMany: (a: { data: unknown[] }) => Promise<unknown> }).createMany({ data: rows });
    }
  }, { timeout: 120_000 });
  forgetSessions(); // toutes les sessions ont été supprimées
}
