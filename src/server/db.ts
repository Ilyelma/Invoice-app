import { PrismaClient } from "@prisma/client";

// Une seule instance, même avec le rechargement à chaud de Next.js en développement.
// shortcut: Prisma en TCP sur l'URL mutualisée Neon ; si les fonctions Netlify saturent les connexions, passer à @prisma/adapter-neon (driver serverless recommandé par Neon).
const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = prisma;

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
