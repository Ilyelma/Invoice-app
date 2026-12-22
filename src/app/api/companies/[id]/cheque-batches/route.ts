import { route } from "@/server/api";
import { chequeBatches } from "@/server/invoices";

/** Remises de chèques déjà utilisées, pour la liste de suggestions du formulaire. */
export const GET = route<{ id: string }>("READER", async ({ params }) => chequeBatches(params.id));
