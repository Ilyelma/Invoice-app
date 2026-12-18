import { body, route } from "@/server/api";
import { deleteProduct, saveProduct } from "@/server/catalog";
import { actorOf } from "@/server/auth";

type P = { id: string };
export const PUT = route<P>("EDITOR", async ({ req, params }) => saveProduct(params.id, await body(req)));
export const DELETE = route<P>("EDITOR", async ({ params, user }) => deleteProduct(params.id, actorOf(user)));
