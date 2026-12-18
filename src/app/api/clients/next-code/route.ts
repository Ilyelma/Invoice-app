import { route } from "@/server/api";
import { nextClientCode } from "@/server/catalog";

export const GET = route("READER", async () => ({ code: await nextClientCode() }));
