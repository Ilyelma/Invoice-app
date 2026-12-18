import { body, route } from "@/server/api";
import { listProducts, saveProduct } from "@/server/catalog";

export const GET = route("READER", async ({ query }) => listProducts(query));
export const POST = route("EDITOR", async ({ req }) => saveProduct(null, await body(req)));
