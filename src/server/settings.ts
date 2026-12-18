// Réglages communs (préfixes des codes clients et des références produits).
import { z } from "zod";
import { prisma } from "./db";
import { nextCode } from "@/lib/numbering";

const prefix = z.string().trim().max(10, "10 caractères maximum").regex(/^[A-Za-z0-9_-]*$/, "Lettres, chiffres, - et _ uniquement");
const digits = z.number({ error: "Nombre de chiffres invalide" }).int().min(1, "1 à 10 chiffres").max(10, "1 à 10 chiffres");
export const settingsSchema = z.object({ clientPrefix: prefix, clientDigits: digits, productPrefix: prefix, productDigits: digits });

// La ligne est créée par la migration ; upsert au cas où une restauration l'aurait omise.
export const getSettings = () => prisma.appSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

export async function saveSettings(raw: unknown) {
  const data = settingsSchema.parse(raw);
  return prisma.appSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
}

export async function nextClientCode() {
  const s = await getSettings();
  const codes = await prisma.client.findMany({ where: { code: { startsWith: s.clientPrefix } }, select: { code: true } });
  return nextCode(s.clientPrefix, s.clientDigits, codes.map((c) => c.code));
}

export async function nextProductReference() {
  const s = await getSettings();
  const refs = await prisma.product.findMany({ where: { reference: { startsWith: s.productPrefix } }, select: { reference: true } });
  return nextCode(s.productPrefix, s.productDigits, refs.map((r) => r.reference));
}
