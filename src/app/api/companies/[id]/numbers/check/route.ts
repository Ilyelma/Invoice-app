import { route } from "@/server/api";
import { isNumberTaken } from "@/server/invoices";

/** Vérification en temps réel : ?number=2026_00012&exclude=<id facture en cours de modification> */
export const GET = route<{ id: string }>("READER", async ({ params, query }) => ({
  taken: query.number ? await isNumberTaken(params.id, query.number.trim(), query.exclude) : false,
}));
