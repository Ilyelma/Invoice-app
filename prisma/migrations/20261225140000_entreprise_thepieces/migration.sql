-- Profil THE PIECES (25 déc. 2026). Migration jouée une seule fois : ne recrée rien si l'entreprise est supprimée
-- plus tard, et ne touche pas une entreprise THE PIECES déjà saisie à la main.
-- Numérotation « 2026_F00011 » (séparateur « _F »), affichée « FACTURE 2026 N° F00011 ».
INSERT INTO "Company" ("id", "name", "legalName", "address", "city", "taxIds", "template", "currencyCode", "currencyLabel",
                       "numberPrefix", "numberSeparator", "seqDigits", "updatedAt")
SELECT 'thepieces', 'THE PIECES', 'THE PIECES', '5 RUE ENNOUSSOUR RDC', 'CASABLANCA',
       '[{"label":"RC","value":"745895"},{"label":"IF","value":"73350175"},{"label":"TP","value":"34266762"},{"label":"ICE","value":"004020170000059"}]'::jsonb,
       'thepieces-v1', 'MAD', 'DH', '', '_F', 5, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Company" WHERE upper(replace("name", ' ', '')) = 'THEPIECES');
