import { route } from "@/server/api";
import { exportBackup, restoreBackup } from "@/server/backup";
import { fileResponse } from "@/server/exports";
import { AppError } from "@/server/errors";

export const maxDuration = 60;

export const GET = route("ADMIN", async () =>
  fileResponse(await exportBackup(), `sauvegarde_facturation_${new Date().toISOString().slice(0, 10)}.json`, "application/json"));

/** Formulaire multipart, champ « file ». Remplace toute la base. */
export const POST = route("ADMIN", async ({ req }) => {
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new AppError("Aucun fichier reçu.");
  await restoreBackup(await file.text());
});
