// Gestion des utilisateurs (réservée aux administrateurs).
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { checkPasswordRules, forgetSessions, hashPassword, hashToken } from "./auth";
import { required, text } from "./validation";

const publicUser = { id: true, login: true, name: true, role: true, active: true, createdAt: true } as const;

export const userSchema = z.object({
  login: required("L'identifiant", 50).transform((s) => s.toLowerCase())
    .refine((s) => /^[a-z0-9._@-]+$/.test(s), "Identifiant : lettres, chiffres, . _ @ - uniquement"),
  name: required("Le nom", 100),
  role: z.enum(["ADMIN", "EDITOR", "READER"], { error: "Rôle invalide" }),
  active: z.boolean().default(true),
  password: text(200).optional(), // obligatoire à la création, facultatif ensuite
});

export const listUsers = () => prisma.user.findMany({ select: publicUser, orderBy: { login: "asc" } });

export async function saveUser(id: string | null, raw: unknown, currentUserId: string) {
  const { password, ...data } = userSchema.parse(raw);
  if (!id && !password) throw new AppError("Le mot de passe est obligatoire.");
  if (password) checkPasswordRules(password);
  if (id === currentUserId && (data.role !== "ADMIN" || !data.active))
    throw new AppError("Vous ne pouvez pas retirer vos propres droits d'administrateur.");
  const clash = await prisma.user.findUnique({ where: { login: data.login } });
  if (clash && clash.id !== id) throw new AppError(`L'identifiant ${data.login} est déjà utilisé.`, 409);
  const full = { ...data, ...(password ? { passwordHash: await hashPassword(password) } : {}) };
  const saved = await prisma.$transaction(async (tx) => {
    const u = id
      ? await tx.user.update({ where: { id }, data: full, select: publicUser })
      : await tx.user.create({ data: { ...full, passwordHash: full.passwordHash! }, select: publicUser });
    // Mot de passe changé ou compte désactivé : on coupe les sessions ouvertes.
    if (id && (password || !data.active)) await tx.session.deleteMany({ where: { userId: id } });
    return u;
  });
  forgetSessions(); // rôle, état ou mot de passe changé : relire en base
  return saved;
}

export async function deleteUser(id: string, currentUserId: string) {
  if (id === currentUserId) throw new AppError("Vous ne pouvez pas supprimer votre propre compte.");
  await prisma.user.delete({ where: { id } });
  forgetSessions();
}

/** Changement de son propre mot de passe : les autres appareils sont déconnectés, la session en cours reste ouverte. */
export async function changeOwnPassword(userId: string, current: string, next: string, keepToken?: string) {
  const bcrypt = (await import("bcryptjs")).default;
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(current, u.passwordHash))) throw new AppError("Mot de passe actuel incorrect.");
  checkPasswordRules(next);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } }),
    prisma.session.deleteMany({ where: { userId, ...(keepToken ? { NOT: { id: hashToken(keepToken) } } : {}) } }),
  ]);
  forgetSessions();
}
