import { body, route } from "@/server/api";
import { getSettings, saveSettings } from "@/server/settings";

export const GET = route("READER", async () => getSettings());
export const PUT = route("ADMIN", async ({ req }) => saveSettings(await body(req)));
