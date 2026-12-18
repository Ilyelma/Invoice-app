import { body, route } from "@/server/api";
import { deleteClient, saveClient } from "@/server/catalog";

type P = { id: string };
export const PUT = route<P>("EDITOR", async ({ req, params }) => saveClient(params.id, await body(req)));
export const DELETE = route<P>("EDITOR", async ({ params }) => deleteClient(params.id));
