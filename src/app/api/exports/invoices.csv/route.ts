import { route } from "@/server/api";
import { fileResponse, invoicesCsv } from "@/server/exports";

export const GET = route("READER", async ({ query }) =>
  fileResponse(await invoicesCsv({ ...query, perPage: 500 }), `Factures_${query.from ?? ""}_${query.to ?? ""}.csv`, "text/csv; charset=utf-8"));
