import { z } from "zod";
import { body, route } from "@/server/api";
import { actorOf } from "@/server/auth";
import { setInvoiceStatus } from "@/server/invoices";

const schema = z.object({ status: z.enum(["NON_PAYEE", "PAYEE"], { error: "Statut invalide" }) });

export const PUT = route<{ id: string }>("EDITOR", async ({ req, params, user }) =>
  setInvoiceStatus(params.id, schema.parse(await body(req)).status, actorOf(user)));
