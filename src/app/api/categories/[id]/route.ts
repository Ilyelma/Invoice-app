import { body, route } from "@/server/api";
import { deleteCategory, saveCategory } from "@/server/catalog";

type P = { id: string };
export const PUT = route<P>("ADMIN", async ({ req, params }) => saveCategory(params.id, await body(req)));
export const DELETE = route<P>("ADMIN", async ({ params }) => deleteCategory(params.id));
