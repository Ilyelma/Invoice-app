import { z } from "zod";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/server/auth";
import { body, route } from "@/server/api";
import { changeOwnPassword } from "@/server/users";

const schema = z.object({ current: z.string(), next: z.string() });

export const PUT = route("READER", async ({ req, user }) => {
  const { current, next } = schema.parse(await body(req));
  await changeOwnPassword(user.id, current, next, (await cookies()).get(SESSION_COOKIE)?.value);
});
