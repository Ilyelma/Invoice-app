import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { setCompanyLogo } from "@/server/companies";
import { AppError } from "@/server/errors";

type P = { id: string };

export const GET = route<P>("READER", async ({ params }) => {
  const c = await prisma.company.findUnique({ where: { id: params.id }, select: { logo: true, logoMime: true } });
  if (!c?.logo) throw new AppError("Aucun logo.", 404);
  return new Response(c.logo, { headers: { "content-type": c.logoMime ?? "image/png", "cache-control": "no-cache" } });
});

// Formulaire multipart avec un champ "logo" ; sans fichier, le logo est retiré.
export const PUT = route<P>("ADMIN", async ({ req, params }) => {
  const file = (await req.formData()).get("logo");
  await setCompanyLogo(params.id, file instanceof File && file.size ? file : null);
});
