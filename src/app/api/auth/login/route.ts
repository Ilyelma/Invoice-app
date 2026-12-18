import { z } from "zod";
import { login, SESSION_COOKIE } from "@/server/auth";
import { body, json } from "@/server/api";
import { toHttpError } from "@/server/errors";

const schema = z.object({ login: z.string().min(1, "Identifiant obligatoire"), password: z.string().min(1, "Mot de passe obligatoire") });

export async function POST(req: Request) {
  try {
    const { login: l, password } = schema.parse(await body(req));
    const { token, expiresAt, user } = await login(l, password);
    const res = json({ id: user.id, name: user.name, role: user.role });
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.headers.append("set-cookie", `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`);
    return res;
  } catch (e) {
    const { status, message } = toHttpError(e);
    return json({ error: message }, { status });
  }
}
