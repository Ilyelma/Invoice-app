-- Préfixes des codes clients et des références produits générés automatiquement.
CREATE TABLE "AppSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "clientPrefix" TEXT NOT NULL DEFAULT 'C',
    "clientDigits" INTEGER NOT NULL DEFAULT 5,
    "productPrefix" TEXT NOT NULL DEFAULT 'P',
    "productDigits" INTEGER NOT NULL DEFAULT 4,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AppSettings" ("id") VALUES (1);
