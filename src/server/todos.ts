// Factures à faire : paiements reçus notés au jour le jour, toutes entreprises confondues.
import { z } from "zod";
import { prisma } from "./db";
import { AppError } from "./errors";
import { cents, isoDate, required, toDate } from "./validation";

export const TODO_PAYMENTS = ["Virement", "Chèque", "Chèque Tijari"] as const;

const todoSchema = z.object({
  date: isoDate,
  amountCents: cents,
  designation: required("La désignation", 500),
  clientName: required("Le client", 200),
  companyId: z.string().min(1, "L'entreprise est obligatoire"),
  paymentMethod: z.enum(TODO_PAYMENTS, { error: "Mode de paiement invalide" }),
  done: z.boolean().default(false),
});

const data = (t: z.infer<typeof todoSchema>) => ({ ...t, date: toDate(t.date), amountCents: BigInt(t.amountCents) });

export const listTodos = () => prisma.invoiceTodo.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }] });

export const createTodo = async (raw: unknown) => prisma.invoiceTodo.create({ data: data(todoSchema.parse(raw)) });

export async function updateTodo(id: string, raw: unknown) {
  const t = todoSchema.parse(raw);
  if (!(await prisma.invoiceTodo.findUnique({ where: { id }, select: { id: true } }))) throw new AppError("Ligne introuvable.", 404);
  return prisma.invoiceTodo.update({ where: { id }, data: data(t) });
}

export async function deleteTodo(id: string) {
  await prisma.invoiceTodo.deleteMany({ where: { id } });
}
