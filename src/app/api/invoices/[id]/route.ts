import { body, route } from "@/server/api";
import { actorOf } from "@/server/auth";
import { deleteInvoice, getInvoice, updateInvoice, type InvoiceInput } from "@/server/invoices";

type P = { id: string };
export const GET = route<P>("READER", async ({ params }) => getInvoice(params.id));
export const PUT = route<P>("EDITOR", async ({ req, params, user }) => updateInvoice(params.id, (await body(req)) as InvoiceInput, actorOf(user)));
export const DELETE = route<P>("EDITOR", async ({ params, user }) => deleteInvoice(params.id, actorOf(user)));
