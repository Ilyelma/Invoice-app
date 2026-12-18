import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

/** Erreur métier : message en français, montré tel quel à l'utilisateur. */
export class AppError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Convertit n'importe quelle erreur en { status, message } lisible. */
export function toHttpError(e: unknown): { status: number; message: string } {
  if (e instanceof AppError) return { status: e.status, message: e.message };
  if (e instanceof ZodError) {
    const i = e.issues[0];
    return { status: 400, message: (i.path.length ? i.path.join(".") + " : " : "") + i.message };
  }
  if (isUniqueViolation(e)) return { status: 409, message: "Cette valeur existe déjà." };
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025")
    return { status: 404, message: "Élément introuvable." };
  console.error(e);
  return { status: 500, message: "Erreur interne du serveur." };
}
