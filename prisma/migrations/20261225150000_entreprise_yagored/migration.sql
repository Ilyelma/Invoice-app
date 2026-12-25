-- Profil YAGORED (25 déc. 2026). Migration jouée une seule fois : ne recrée rien si l'entreprise est supprimée
-- plus tard, et ne touche pas une entreprise YAGORED déjà saisie à la main.
INSERT INTO "Company" ("id", "name", "legalName", "address", "city", "taxIds", "template", "currencyCode", "currencyLabel",
                       "numberPrefix", "numberSeparator", "seqDigits", "updatedAt")
SELECT 'yagored', 'YAGORED', 'YAGORED', '5 RUE ENNOUSSOUR RDC', 'CASABLANCA',
       '[{"label":"RC","value":"746195"},{"label":"IF","value":"73349140"},{"label":"TP","value":"34266761"},{"label":"ICE","value":"004020271000048"}]'::jsonb,
       'yagored-v1', 'MAD', 'DH', '', '_', 5, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Company" WHERE upper(replace("name", ' ', '')) = 'YAGORED');
