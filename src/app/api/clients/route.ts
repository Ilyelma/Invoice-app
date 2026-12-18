import { body, route } from "@/server/api";
import { listClients, saveClient } from "@/server/catalog";

export const GET = route("READER", async ({ query }) => listClients(query));
export const POST = route("EDITOR", async ({ req }) => saveClient(null, await body(req)));
