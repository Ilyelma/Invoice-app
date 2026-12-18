import { body, route } from "@/server/api";
import { actorOf } from "@/server/auth";
import { setReconciliation } from "@/server/declaration";

export const PUT = route<{ id: string }>("EDITOR", async ({ req, params, user }) =>
  setReconciliation(params.id, await body(req), actorOf(user)));
