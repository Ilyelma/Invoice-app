import { z } from "zod";
import { body, route } from "@/server/api";
import { numberingInfo, setSequenceStart } from "@/server/invoices";

type P = { id: string };
const year = z.coerce.number({ error: "Année invalide" }).int().min(2000, "Année invalide").max(2100, "Année invalide");

/** Numéros libres et suggestion : ?year=2026 */
export const GET = route<P>("READER", async ({ params, query }) =>
  numberingInfo(params.id, year.parse(query.year ?? new Date().getFullYear())));

/** Premier numéro géré pour une année : { year, startValue } */
export const PUT = route<P>("ADMIN", async ({ req, params }) => {
  const b = z.object({ year, startValue: z.number().int() }).parse(await body(req));
  await setSequenceStart(params.id, b.year, b.startValue);
  return numberingInfo(params.id, b.year);
});
