import { route } from "@/server/api";
import { fileResponse, invoicePdf } from "@/server/exports";

export const GET = route<{ id: string }>("READER", async ({ params, query }) => {
  const { name, data } = await invoicePdf(params.id);
  return fileResponse(data, name, "application/pdf", query.download !== "1");
});
