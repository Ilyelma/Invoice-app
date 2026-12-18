import { route } from "@/server/api";
import { declarationPdf, fileResponse } from "@/server/exports";

export const GET = route("READER", async ({ query }) => {
  const { name, data } = await declarationPdf(query, query.pointage === "1");
  return fileResponse(data, name, "application/pdf", true);
});
