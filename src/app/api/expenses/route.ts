import { body, route } from "@/server/api";
import { createExpense } from "@/server/declaration";

/** Nouvelle dépense : { companyId, date, label, amountCents, note } (la liste vient avec la déclaration) */
export const POST = route("EDITOR", async ({ req }) => createExpense(await body(req)));
