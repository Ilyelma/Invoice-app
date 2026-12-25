// Entreprises émettrices.
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { required, taxIds, text } from "./validation";

export const TEMPLATES = ["zkmaroc-v1", "nextplus-v1", "boxtard-v1", "thepieces-v1", "yagored-v1", "classique-v1"] as const;

export const companySchema = z.object({
  name: required("Le nom", 100),
  legalName: required("La raison sociale", 200),
  address: text(300).default(""),
  city: text(100).default(""),
  email: text(200).default(""),
  phone: text(50).default(""),
  taxIds: taxIds.default([]),
  bankDetails: text(500).default(""),
  legalMentions: text(1000).default(""),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur invalide").default("#1f2937"),
  template: z.enum(TEMPLATES, { error: "Modèle de facture inconnu" }).default("classique-v1"),
  currencyCode: z.string().regex(/^[A-Z]{3}$/, "Code devise invalide (ex. MAD)").default("MAD"),
  currencyLabel: required("Le libellé de la devise", 10).default("DH"),
  numberPrefix: text(20).default(""),
  numberSeparator: text(3).default("_"),
  seqDigits: z.number().int().min(1, "1 à 10 chiffres").max(10, "1 à 10 chiffres").default(5),
  archived: z.boolean().default(false),
});

// Le logo (binaire) n'est jamais renvoyé dans les listes.
const omitLogo = { logo: false } as const;

export const listCompanies = () => prisma.company.findMany({ orderBy: { name: "asc" }, omit: omitLogo });

export async function getCompany(id: string) {
  const c = await prisma.company.findUnique({ where: { id }, omit: omitLogo });
  if (!c) throw new AppError("Entreprise introuvable.", 404);
  return c;
}

export async function saveCompany(id: string | null, raw: unknown) {
  const data = companySchema.parse(raw);
  return id
    ? prisma.company.update({ where: { id }, data, omit: omitLogo })
    : prisma.company.create({ data, omit: omitLogo });
}

const LOGO_TYPES = ["image/png", "image/jpeg"];

export async function setCompanyLogo(id: string, file: File | null) {
  if (file) {
    if (!LOGO_TYPES.includes(file.type)) throw new AppError("Le logo doit être une image PNG ou JPEG.");
    if (file.size > 500_000) throw new AppError("Le logo ne doit pas dépasser 500 Ko.");
  }
  await prisma.company.update({
    where: { id },
    data: file ? { logo: Buffer.from(await file.arrayBuffer()), logoMime: file.type } : { logo: null, logoMime: null },
  });
}
