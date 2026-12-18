import { body, route } from "@/server/api";
import { listUsers, saveUser } from "@/server/users";

export const GET = route("ADMIN", async () => listUsers());
export const POST = route("ADMIN", async ({ req, user }) => saveUser(null, await body(req), user.id));
