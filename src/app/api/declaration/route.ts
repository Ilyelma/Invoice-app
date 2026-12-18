import { route } from "@/server/api";
import { getDeclaration } from "@/server/declaration";

/** ?companyId=…&from=2026-01-01&to=2026-03-31&filter=toutes|pointees|non_pointees */
export const GET = route("READER", async ({ query }) => getDeclaration(query));
