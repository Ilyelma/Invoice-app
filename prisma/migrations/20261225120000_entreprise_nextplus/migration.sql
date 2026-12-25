-- Profil NEXTPLUS (25 déc. 2026). Migration jouée une seule fois : ne recrée rien si l'entreprise est supprimée
-- plus tard, et ne touche pas une entreprise NEXTPLUS déjà saisie à la main.
INSERT INTO "Company" ("id", "name", "legalName", "address", "city", "taxIds", "template", "currencyCode", "currencyLabel",
                       "numberPrefix", "numberSeparator", "seqDigits", "updatedAt")
SELECT 'nextplus', 'NEXTPLUS', 'NEXTPLUS', '29 RUE MOHAMED EL BAAMRANI RES SARA 2 ETG 2 N° 206', 'CASABLANCA',
       '[{"label":"RC","value":"745891"},{"label":"IF","value":"73349786"},{"label":"TP","value":"32303164"},{"label":"ICE","value":"004020172000005"}]'::jsonb,
       'nextplus-v1', 'MAD', 'DH', '', '_', 5, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Company" WHERE upper(replace("name", ' ', '')) = 'NEXTPLUS');
