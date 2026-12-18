import { route } from "@/server/api";
import { nextProductReference } from "@/server/settings";

export const GET = route("READER", async () => ({ reference: await nextProductReference() }));
