// Enveloppe commune des routes API : authentification, rôle, erreurs en français, JSON (BigInt → nombre).
import type { Role, User } from "@prisma/client";
import { requireUser } from "./auth";
import { AppError, toHttpError } from "./errors";

type Ctx<P> = { req: Request; user: User; params: P; query: Record<string, string> };

export function json(data: unknown, init?: ResponseInit) {
  // Les totaux en centimes restent < 2^53 : conversion sans perte.
  const body = JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? Number(v) : v));
  return new Response(body, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
}

export function route<P = Record<string, never>>(min: Role, fn: (ctx: Ctx<P>) => Promise<unknown>) {
  return async (req: Request, { params }: { params: Promise<P> }) => {
    try {
      const user = await requireUser(min);
      const query = Object.fromEntries(new URL(req.url).searchParams);
      const result = await fn({ req, user, params: await params, query });
      return result instanceof Response ? result : json(result ?? { ok: true });
    } catch (e) {
      const { status, message } = toHttpError(e);
      return json({ error: message }, { status });
    }
  };
}

export async function body(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError("Requête invalide.");
  }
}
