import { body, route } from "@/server/api";
import { createTodo, listTodos } from "@/server/todos";

export const GET = route("READER", async () => listTodos());
/** Nouvelle ligne : { date, amountCents, designation, clientName, companyId, paymentMethod } */
export const POST = route("EDITOR", async ({ req }) => createTodo(await body(req)));
