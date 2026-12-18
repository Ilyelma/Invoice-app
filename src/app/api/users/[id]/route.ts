import { body, route } from "@/server/api";
import { deleteUser, saveUser } from "@/server/users";

type P = { id: string };
export const PUT = route<P>("ADMIN", async ({ req, params, user }) => saveUser(params.id, await body(req), user.id));
export const DELETE = route<P>("ADMIN", async ({ params, user }) => deleteUser(params.id, user.id));
