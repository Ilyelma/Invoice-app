// Données de départ : l'entreprise ZK MAROC (infos reprises de l'ancienne application),
// les taux de TVA, et des clients / produits de démonstration fictifs.
// Lancer avec : npm run db:seed (sans effet si un utilisateur existe déjà)
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  // Exécuté à chaque déploiement Netlify : ne fait rien si la base est déjà initialisée,
  // pour ne jamais recréer des données supprimées ensuite.
  if (await prisma.user.count()) {
    console.log("Base déjà initialisée : seed ignoré.");
    return;
  }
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
    { label: "TVA 10 % (transport)", rateBp: 1000 },
  ];
  for (const r of rates) {
    await prisma.taxRate.upsert({ where: { rateBp: r.rateBp }, update: {}, create: r });
  }

  // ── Entreprise ZK MAROC ──
  const existing = await prisma.company.findFirst({ where: { name: "ZK MAROC" } });
  if (!existing) {
    await prisma.company.create({
      data: {
        name: "ZK MAROC",
        legalName: "ZK MAROC",
        address: "29 RUE MOHAMED EL BAAMRANI RES SARA 2 ETG 2 N° 206",
        city: "CASABLANCA",
        email: "zkmaroc@outlook.fr",
        taxIds: [
          { label: "RC", value: "703181" },
          { label: "IF", value: "68812554" },
          { label: "TP", value: "32302276" },
          { label: "ICE", value: "003842605000089" },
        ],
        color: "#C8A84B",
        template: "zkmaroc-v1",
        currencyCode: "MAD",
        currencyLabel: "DH",
        numberPrefix: "",
        numberSeparator: "_",
        seqDigits: 5,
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

  // ── Produits (partagés, stock illimité) : prix de référence TTC ──
  const products = [
    { reference: "P0001", designation: "Location chargeuse sur pneus", unit: "jour", unitPriceTtcCents: 1_612_500, vatRateBp: 2000, category: "Engins de chantier" },
    { reference: "P0002", designation: "Location camion benne", unit: "jour", unitPriceTtcCents: 618_000, vatRateBp: 2000, category: "Transport" },
    { reference: "P0003", designation: "Location grue mobile 100 t", unit: "jour", unitPriceTtcCents: 20_600_000, vatRateBp: 2000, category: "Levage" },
    { reference: "P0004", designation: "Location groupe électrogène", unit: "jour", unitPriceTtcCents: 1_860_000, vatRateBp: 2000, category: "Équipements" },
    { reference: "P0005", designation: "Main d'œuvre", unit: "h", unitPriceTtcCents: 18_000, vatRateBp: 2000, category: "Main d'œuvre" },
    { reference: "P0006", designation: "Transport de matériaux", unit: "voyage", unitPriceTtcCents: 132_000, vatRateBp: 1000, category: "Transport" },
  ];
  const names = [...new Set(products.map((p) => p.category))];
  for (const [i, name] of names.entries()) await prisma.category.create({ data: { name, position: i + 1 } });
  const cats = new Map((await prisma.category.findMany()).map((c) => [c.name, c.id]));
  for (const { category, ...p } of products) {
    await prisma.product.create({ data: { ...p, categoryId: cats.get(category) } });
  }

  console.log(`Seed terminé. Connexion : admin / ${process.env.SEED_ADMIN_PASSWORD ? "(SEED_ADMIN_PASSWORD)" : adminPassword}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
