import { route } from "@/server/api";
import { searchAll } from "@/server/search";

/** ?companyId=…&q=… */
export const GET = route("READER", async ({ query }) => searchAll(query.companyId ?? "", query.q ?? ""));
