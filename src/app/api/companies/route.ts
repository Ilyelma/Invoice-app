import { body, route } from "@/server/api";
import { listCompanies, saveCompany } from "@/server/companies";

export const GET = route("READER", async () => listCompanies());
export const POST = route("ADMIN", async ({ req }) => saveCompany(null, await body(req)));
