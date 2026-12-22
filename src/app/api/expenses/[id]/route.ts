import { body, route } from "@/server/api";
import { deleteExpense, updateExpense } from "@/server/declaration";

export const PUT = route<{ id: string }>("EDITOR", async ({ req, params }) => updateExpense(params.id, await body(req)));
export const DELETE = route<{ id: string }>("EDITOR", async ({ params }) => deleteExpense(params.id));
