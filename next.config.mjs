/** @type {import('next').NextConfig} */
// En-têtes de sécurité sur toutes les pages : pas d'affichage dans un cadre d'un autre site, pas de devinette du type de fichier.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

export default {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  serverExternalPackages: ["@prisma/client", "bcryptjs", "@react-pdf/renderer"],
  outputFileTracingIncludes: {
    // Polices et images des modèles PDF, lues sur le disque à l'exécution
    "/api/**": ["./src/pdf/**/*"],
    // pdfkit charge ses polices standard par un require dynamique, invisible au traçage.
    // Sans elles, @react-pdf plante au chargement et fait tomber toute la fonction Netlify.
    "/**": ["./node_modules/pdfkit/js/standard-fonts/**/*"],
  },
};
