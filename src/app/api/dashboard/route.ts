import { route } from "@/server/api";
import { getDashboard } from "@/server/dashboard";

export const GET = route("READER", async ({ query }) => getDashboard(query));
