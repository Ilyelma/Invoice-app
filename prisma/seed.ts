// Données de démonstration. Toutes fictives.
// Lancer avec : npm run db:seed (idempotent : relançable sans doublons)
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  // ── Compte administrateur ──
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "admin1234";
  await prisma.user.upsert({
    where: { login: "admin" },
    update: {},
    create: {
      login: "admin",
      name: "Administrateur",
      role: Role.ADMIN,
      passwordHash: await bcrypt.hash(adminPassword, 12),
    },
  });

  // ── Taux de TVA (valeurs de départ, modifiables dans les paramètres) ──
  const rates = [
    { label: "TVA 20 %", rateBp: 2000, isDefault: true },
    { label: "TVA 14 %", rateBp: 1400 },
    { label: "TVA 10 %", rateBp: 1000 },
    { label: "TVA 7 %", rateBp: 700 },
    { label: "Exonéré (0 %)", rateBp: 0 },
  ];
  for (const r of rates) {
    await prisma.taxRate.upsert({ where: { rateBp: r.rateBp }, update: {}, create: r });
  }

  // ── Entreprise de démonstration ──
  const existing = await prisma.company.findFirst({ where: { name: "Entreprise Démo" } });
  if (!existing) {
    await prisma.company.create({
      data: {
        name: "Entreprise Démo",
        legalName: "ENTREPRISE DÉMO SARL",
        address: "12 rue de l'Exemple",
        city: "Casablanca",
        email: "contact@exemple.test",
        phone: "+212 5 00 00 00 00",
        taxIds: [
          { label: "RC", value: "000000" },
          { label: "IF", value: "00000000" },
          { label: "ICE", value: "000000000000000" },
        ],
        bankDetails: "Banque Exemple — RIB 000 000 0000000000000000 00",
        legalMentions: "Société à responsabilité limitée au capital de 100 000 DH.",
        color: "#1f4e79",
        template: "classique",
        currencyCode: "MAD",
        currencyLabel: "DH",
        numberFormat: "FA-{YYYY}-{SEQ}",
        seqDigits: 4,
        seqResetYearly: true,
      },
    });
  }

  // ── Clients (partagés entre entreprises) ──
  const clients = [
    { code: "C00001", name: "Atlas Construction SARL", kind: "Professionnel", city: "Casablanca" },
    { code: "C00002", name: "Rif Transport", kind: "Professionnel", city: "Tanger" },
    { code: "C00003", name: "Béton du Sud", kind: "Professionnel", city: "Agadir" },
    { code: "C00004", name: "M. Karim Exemple", kind: "Particulier", city: "Rabat" },
  ];
  for (const c of clients) {
    await prisma.client.upsert({
      where: { code: c.code },
      update: {},
      create: { ...c, taxIds: [{ label: "ICE", value: "000000000000000" }] },
    });
  }

  // ── Produits (partagés, stock illimité) ──
  const products = [
    { reference: "P0001", designation: "Location chargeuse sur pneus", unit: "jour", unitPriceHtCents: 1_343_750, vatRateBp: 2000, category: "Engins de chantier" },
    { reference: "P0002", designation: "Location camion benne", unit: "jour", unitPriceHtCents: 515_000, vatRateBp: 2000, category: "Transport" },
    { reference: "P0003", designation: "Location grue mobile 100 t", unit: "jour", unitPriceHtCents: 17_166_667, vatRateBp: 2000, category: "Levage" },
    { reference: "P0004", designation: "Location groupe électrogène", unit: "jour", unitPriceHtCents: 1_550_000, vatRateBp: 2000, category: "Équipements" },
    { reference: "P0005", designation: "Main d'œuvre", unit: "h", unitPriceHtCents: 15_000, vatRateBp: 2000, category: "Main d'œuvre" },
    { reference: "P0006", designation: "Transport de matériaux", unit: "voyage", unitPriceHtCents: 120_000, vatRateBp: 1400, category: "Transport" },
  ];
  for (const p of products) {
    await prisma.product.upsert({ where: { reference: p.reference }, update: {}, create: p });
  }

  console.log(`Seed terminé. Connexion : admin / ${process.env.SEED_ADMIN_PASSWORD ? "(SEED_ADMIN_PASSWORD)" : adminPassword}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
