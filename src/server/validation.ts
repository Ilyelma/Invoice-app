import { z } from "zod";

// Messages d'erreur en français pour les règles communes.
export const text = (max = 500) => z.string().trim().max(max, `${max} caractères maximum`);
export const required = (label: string, max = 500) => text(max).min(1, `${label} est obligatoire`);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide (AAAA-MM-JJ)")
  .refine((s) => !Number.isNaN(Date.parse(s + "T00:00:00Z")), "Date invalide");
export const cents = z.number({ error: "Montant invalide" }).int("Montant invalide").min(0, "Le montant doit être positif").max(2_000_000_000, "Montant trop élevé");
export const rateBp = z.number({ error: "Taux invalide" }).int("Taux invalide").min(0, "Taux invalide").max(10000, "Taux invalide");
export const taxIds = z.array(z.object({ label: required("Le libellé", 30), value: text(60) })).max(10);

/** Date "AAAA-MM-JJ" → Date UTC minuit (colonnes @db.Date). */
export const toDate = (s: string) => new Date(s + "T00:00:00Z");
export const fromDate = (d: Date) => d.toISOString().slice(0, 10);
