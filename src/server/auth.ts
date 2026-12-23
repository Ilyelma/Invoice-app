// Authentification : identifiant + mot de passe haché (bcrypt), session en base, cookie httpOnly.
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { Role, User } from "@prisma/client";
import { prisma } from "./db";
import { AppError } from "./errors";

export const SESSION_COOKIE = "session";
const SESSION_DAYS = 30;
// Contre les essais de mots de passe en série : compte bloqué 15 min après 5 échecs de suite.
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export const hashPassword = (pwd: string) => bcrypt.hash(pwd, 12);

export function checkPasswordRules(pwd: string) {
  if (pwd.length < 8) throw new AppError("Le mot de passe doit contenir au moins 8 caractères.");
}

/** Vérifie les identifiants et renvoie le jeton de session à placer dans le cookie. */
export async function login(loginName: string, password: string) {
  const user = await prisma.user.findUnique({ where: { login: loginName.trim().toLowerCase() } });
  // Comparaison même si l'utilisateur n'existe pas : temps de réponse identique.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (user?.lockedUntil && user.lockedUntil > new Date())
    throw new AppError(`Trop d'essais. Réessayez dans ${Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000)} min.`, 429);
  if (user && !ok) {
    const { failedLogins } = await prisma.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } } });
    if (failedLogins >= MAX_FAILED)
      await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
  }
  if (!user || !ok || !user.active) throw new AppError("Identifiant ou mot de passe incorrect.", 401);
  if (user.failedLogins || user.lockedUntil) await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await prisma.session.create({ data: { id: hashToken(token), userId: user.id, expiresAt } });
  return { token, expiresAt, user };
}

export async function logout(token: string) {
  forgetSessions();
  await prisma.session.deleteMany({ where: { id: hashToken(token) } });
}

// Sessions vérifiées gardées 60 s en mémoire par le serveur : évite un aller-retour vers la base (~0,1 s) à chaque appel.
// Vidé à la déconnexion et à chaque changement d'utilisateur ; une autre instance du serveur peut garder l'ancien état ≤ 60 s.
const SESSION_CACHE_MS = 60_000;
const sessionCache = new Map<string, { user: User; until: number }>();
export const forgetSessions = () => sessionCache.clear();

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const id = hashToken(token);
  const hit = sessionCache.get(id);
  if (hit && hit.until > Date.now()) return hit.user;
  const s = await prisma.session.findUnique({ where: { id }, include: { user: true } });
  if (!s || s.expiresAt < new Date() || !s.user.active) { sessionCache.delete(id); return null; }
  sessionCache.set(id, { user: s.user, until: Math.min(Date.now() + SESSION_CACHE_MS, s.expiresAt.getTime()) });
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
