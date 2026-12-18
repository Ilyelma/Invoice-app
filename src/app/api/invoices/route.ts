import { body, route } from "@/server/api";
import { actorOf } from "@/server/auth";
import { createInvoice, listInvoices, type InvoiceInput } from "@/server/invoices";

export const GET = route("READER", async ({ query }) => listInvoices(query));
export const POST = route("EDITOR", async ({ req, user }) => createInvoice((await body(req)) as InvoiceInput, actorOf(user)));
