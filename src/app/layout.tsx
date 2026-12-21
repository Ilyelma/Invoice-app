import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";

// Polices hébergées dans le dépôt : le build ne dépend plus de Google Fonts (échecs « next/font » sur Netlify).
const sans = localFont({
  src: [
    { path: "./fonts/poppins-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/poppins-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/poppins-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-sans",
  display: "swap",
});
const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = { title: "Facturation" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Thème posé avant l'affichage pour éviter un flash clair : choix enregistré, sinon celui du système.
            Reposé s'il disparaît : sur Netlify, une erreur d'hydratation fait recréer <html> par React, sans l'attribut. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var s=function(){var d=document.documentElement;d&&!d.dataset.theme&&(d.dataset.theme=localStorage.getItem("theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"))};s();new MutationObserver(s).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:["data-theme"]})}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
