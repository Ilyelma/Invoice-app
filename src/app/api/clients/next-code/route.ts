import { route } from "@/server/api";
import { nextClientCode } from "@/server/settings";

export const GET = route("READER", async () => ({ code: await nextClientCode() }));
