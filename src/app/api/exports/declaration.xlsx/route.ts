import { route } from "@/server/api";
import { declarationXlsx, fileResponse } from "@/server/exports";

export const GET = route("READER", async ({ query }) => {
  const { name, data } = await declarationXlsx(query);
  return fileResponse(data, name, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
});
