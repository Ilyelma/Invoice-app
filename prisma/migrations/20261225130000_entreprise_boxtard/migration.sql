-- Profil BOXTARD (25 déc. 2026). Migration jouée une seule fois : ne recrée rien si l'entreprise est supprimée
-- plus tard, et ne touche pas une entreprise BOXTARD déjà saisie à la main.
INSERT INTO "Company" ("id", "name", "legalName", "address", "city", "taxIds", "template", "currencyCode", "currencyLabel",
                       "numberPrefix", "numberSeparator", "seqDigits", "updatedAt")
SELECT 'boxtard', 'BOXTARD', 'BOXTARD', '29 RUE MOHAMED EL BAAMRANI RES SARA 2 ETG 2 N° 206', 'CASABLANCA',
       '[{"label":"RC","value":"745893"},{"label":"IF","value":"73349814"},{"label":"TP","value":"32303165"},{"label":"ICE","value":"004029002000021"}]'::jsonb,
       'boxtard-v1', 'MAD', 'DH', '', '_', 5, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Company" WHERE upper(replace("name", ' ', '')) = 'BOXTARD');
