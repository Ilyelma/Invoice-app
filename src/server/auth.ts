// Authentification : identifiant + mot de passe haché (bcrypt), session en base, cookie httpOnly.
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { Role, User } from "@prisma/client";
import { prisma } from "./db";
import { AppError } from "./errors";

export const SESSION_COOKIE = "session";
const SESSION_DAYS = 30;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export const hashPassword = (pwd: string) => bcrypt.hash(pwd, 12);

export function checkPasswordRules(pwd: string) {
  if (pwd.length < 8) throw new AppError("Le mot de passe doit contenir au moins 8 caractères.");
}

/** Vérifie les identifiants et renvoie le jeton de session à placer dans le cookie. */
export async function login(loginName: string, password: string) {
  const user = await prisma.user.findUnique({ where: { login: loginName.trim().toLowerCase() } });
  // Comparaison même si l'utilisateur n'existe pas : temps de réponse identique.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!user || !ok || !user.active) throw new AppError("Identifiant ou mot de passe incorrect.", 401);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await prisma.session.create({ data: { id: hashToken(token), userId: user.id, expiresAt } });
  return { token, expiresAt, user };
}

export async function logout(token: string) {
  await prisma.session.deleteMany({ where: { id: hashToken(token) } });
}

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const s = await prisma.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
  if (!s || s.expiresAt < new Date() || !s.user.active) return null;
  return s.user;
}

export async function currentUser() {
  return userFromToken((await cookies()).get(SESSION_COOKIE)?.value);
}

const RANK: Record<Role, number> = { READER: 0, EDITOR: 1, ADMIN: 2 };

/** Exige un utilisateur connecté ayant au moins le rôle demandé. */
export async function requireUser(min: Role = "READER") {
  const user = await currentUser();
  if (!user) throw new AppError("Vous devez être connecté.", 401);
  if (RANK[user.role] < RANK[min]) throw new AppError("Vous n'avez pas les droits pour cette action.", 403);
  return user;
}

export const actorOf = (u: User) => ({ id: u.id, name: u.name });
