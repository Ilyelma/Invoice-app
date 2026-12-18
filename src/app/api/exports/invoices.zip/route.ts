import { route } from "@/server/api";
import { fileResponse, invoicesZip } from "@/server/exports";

export const maxDuration = 60;

export const GET = route("READER", async ({ query }) =>
  fileResponse(await invoicesZip({ ...query, perPage: 500 }), `Factures_PDF_${query.from ?? ""}_${query.to ?? ""}.zip`, "application/zip"));
