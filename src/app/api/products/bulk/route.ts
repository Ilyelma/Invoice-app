import { body, route } from "@/server/api";
import { bulkProducts } from "@/server/catalog";
import { actorOf } from "@/server/auth";

export const POST = route("EDITOR", async ({ req, user }) => bulkProducts(await body(req), actorOf(user)));
