-- Spinta in sospeso verso BGG (outbox): una modifica che BGG deve ricevere
-- segna la riga nello stesso salvataggio; la sync la spinge finché BGG non
-- conferma, e intanto non la sovrascrive. Additiva: il codice precedente
-- ignora le colonne nuove.
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "bggPendingAt" TIMESTAMP(3);
ALTER TABLE "Play" ADD COLUMN IF NOT EXISTS "bggPendingAt" TIMESTAMP(3);

-- Ultima scrittura locale di una partita (Game ce l'ha già): la sync non
-- applica uno snapshot BGG preso prima. Le righe esistenti partono dalla
-- creazione, che è l'ultima scrittura nota.
ALTER TABLE "Play" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Play" SET "updatedAt" = "createdAt";

-- Recupero: giochi collegati a BGG che non hanno mai avuto la loro voce
-- (spinta fallita o mai tentata). Esclusi i venduti per scelta (TMNT resta
-- solo qui) e i "giocato come ospite", che su BGG non vanno.
UPDATE "Game" SET "bggPendingAt" = NOW()
WHERE "bggId" IS NOT NULL AND "bggCollId" IS NULL
  AND "status" NOT IN ('Venduto', 'GiocatoEsterno');

-- Inverso:
--   ALTER TABLE "Game" DROP COLUMN "bggPendingAt";
--   ALTER TABLE "Play" DROP COLUMN "bggPendingAt";
--   ALTER TABLE "Play" DROP COLUMN "updatedAt";
