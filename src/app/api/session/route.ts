import { route } from "@/server/api";
import { listCompanies } from "@/server/companies";
import { listCategories, listTaxRates } from "@/server/catalog";

// Tout ce que l'application charge à l'ouverture, en un seul appel (au lieu de quatre).
export const GET = route("READER", async ({ user }) => {
  const [companies, taxRates, categories] = await Promise.all([listCompanies(), listTaxRates(), listCategories()]);
  return { me: { id: user.id, login: user.login, name: user.name, role: user.role }, companies, taxRates, categories };
});
