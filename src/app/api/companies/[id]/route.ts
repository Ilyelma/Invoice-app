import { body, route } from "@/server/api";
import { actorOf } from "@/server/auth";
import { deleteCompany, getCompany, saveCompany } from "@/server/companies";

type P = { id: string };
export const GET = route<P>("READER", async ({ params }) => getCompany(params.id));
export const PUT = route<P>("ADMIN", async ({ req, params }) => saveCompany(params.id, await body(req)));
export const DELETE = route<P>("ADMIN", async ({ params, user }) => deleteCompany(params.id, actorOf(user)));
