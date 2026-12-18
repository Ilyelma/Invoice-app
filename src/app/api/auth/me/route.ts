import { route } from "@/server/api";

export const GET = route("READER", async ({ user }) => ({ id: user.id, login: user.login, name: user.name, role: user.role }));
