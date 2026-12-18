import { body, route } from "@/server/api";
import { getCompany, saveCompany } from "@/server/companies";

type P = { id: string };
export const GET = route<P>("READER", async ({ params }) => getCompany(params.id));
export const PUT = route<P>("ADMIN", async ({ req, params }) => saveCompany(params.id, await body(req)));
