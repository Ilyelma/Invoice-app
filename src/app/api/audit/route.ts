import { prisma } from "@/server/db";
import { route } from "@/server/api";

/** Journal d'audit (suppressions) : ?companyId=… */
export const GET = route("READER", async ({ query }) =>
  prisma.auditLog.findMany({ where: { companyId: query.companyId || undefined }, orderBy: { createdAt: "desc" }, take: 500 }));
