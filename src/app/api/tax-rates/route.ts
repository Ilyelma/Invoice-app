import { body, route } from "@/server/api";
import { listTaxRates, saveTaxRate } from "@/server/catalog";

export const GET = route("READER", async () => listTaxRates());
export const POST = route("ADMIN", async ({ req }) => saveTaxRate(null, await body(req)));
