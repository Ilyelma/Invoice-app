import { body, route } from "@/server/api";
import { listCategories, saveCategory } from "@/server/catalog";

export const GET = route("READER", async () => listCategories());
export const POST = route("ADMIN", async ({ req }) => saveCategory(null, await body(req)));
