/** @type {import('next').NextConfig} */
export default {
  serverExternalPackages: ["@prisma/client", "bcryptjs", "@react-pdf/renderer"],
  // Polices et images des modèles PDF, lues sur le disque à l'exécution
  outputFileTracingIncludes: { "/api/**": ["./src/pdf/**/*"] },
};
