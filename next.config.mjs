/** @type {import('next').NextConfig} */
export default {
  serverExternalPackages: ["@prisma/client", "bcryptjs", "@react-pdf/renderer"],
  outputFileTracingIncludes: {
    // Polices et images des modèles PDF, lues sur le disque à l'exécution
    "/api/**": ["./src/pdf/**/*"],
    // pdfkit charge ses polices standard par un require dynamique, invisible au traçage.
    // Sans elles, @react-pdf plante au chargement et fait tomber toute la fonction Netlify.
    "/**": ["./node_modules/pdfkit/js/standard-fonts/**/*"],
  },
};
