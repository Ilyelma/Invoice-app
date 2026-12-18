import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { importProducts } from "@/server/import";

export const maxDuration = 60;

/** Multipart : champ « file ». ?apply=1 enregistre ; sinon simple aperçu. */
export const POST = route("EDITOR", async ({ req, query }) => {
  const file = (await req.formData()).get("file");
  if (!(file instanceof File) || !file.size) throw new AppError("Aucun fichier reçu.");
  if (file.size > 5_000_000) throw new AppError("Fichier trop volumineux (5 Mo maximum).");
  return importProducts(file, query.apply !== "1");
});
