import { body, route } from "@/server/api";
import { saveTaxRate } from "@/server/catalog";

export const PUT = route<{ id: string }>("ADMIN", async ({ req, params }) => saveTaxRate(params.id, await body(req)));
