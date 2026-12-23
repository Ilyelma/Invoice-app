import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { hashPassword, login, userFromToken, forgetSessions } from "@/server/auth";
import { changeOwnPassword } from "@/server/users";
import { createInvoice } from "@/server/invoices";
import { invoicesCsv } from "@/server/exports";
import { actor, resetDb } from "./helpers";

let ctx: Awaited<ReturnType<typeof resetDb>>;
beforeEach(async () => {
  ctx = await resetDb();
  await prisma.user.create({ data: { login: "ilias", name: "Ilias", role: "ADMIN", passwordHash: await hashPassword("bon-mot-de-passe") } });
});

describe("sécurité", () => {
  it("bloque le compte après 5 mauvais mots de passe, même avec le bon ensuite", async () => {
    for (let i = 0; i < 5; i++) await expect(login("ilias", "faux")).rejects.toThrow("incorrect");
    await expect(login("ilias", "bon-mot-de-passe")).rejects.toThrow("Trop d'essais");
    await prisma.user.update({ where: { login: "ilias" }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await expect(login("ilias", "bon-mot-de-passe")).resolves.toMatchObject({ user: { login: "ilias" } });
    expect(await prisma.user.findUnique({ where: { login: "ilias" } })).toMatchObject({ failedLogins: 0, lockedUntil: null });
  });

  it("une connexion réussie remet le compteur d'échecs à zéro", async () => {
    for (let i = 0; i < 4; i++) await expect(login("ilias", "faux")).rejects.toThrow();
    await login("ilias", "bon-mot-de-passe");
    await expect(login("ilias", "faux")).rejects.toThrow("incorrect");
    expect((await prisma.user.findUnique({ where: { login: "ilias" } }))?.failedLogins).toBe(1);
  });

  it("changer son mot de passe déconnecte les autres appareils, pas celui en cours", async () => {
    const ici = await login("ilias", "bon-mot-de-passe");
    const ailleurs = await login("ilias", "bon-mot-de-passe");
    await changeOwnPassword(ici.user.id, "bon-mot-de-passe", "nouveau-mot-de-passe", ici.token);
    forgetSessions();
    expect(await userFromToken(ici.token)).not.toBeNull();
    expect(await userFromToken(ailleurs.token)).toBeNull();
  });

  it("le CSV neutralise les formules Excel dans les noms", async () => {
    await prisma.client.update({ where: { id: ctx.client.id }, data: { name: "=HYPERLINK(\"x\")" } });
    await createInvoice({ companyId: ctx.company.id, clientId: ctx.client.id, issueDate: "2026-05-02", lines: [{ productId: ctx.grue.id, quantityMilli: 1000 }] }, actor);
    const line = (await invoicesCsv({ companyId: ctx.company.id, from: "2026-05-01", to: "2026-05-31" })).split("\r\n")[1];
    expect(line.split(";")[2]).toBe(`"'=HYPERLINK(""x"")"`);
  });
});
