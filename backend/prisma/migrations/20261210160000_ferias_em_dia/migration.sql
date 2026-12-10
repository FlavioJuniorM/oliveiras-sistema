-- Férias em dia: o dono informou (10/12/2026) que todos os funcionários já tiraram as férias.
-- Os períodos de férias que terminaram até esta data deixam de aparecer como "sem lançamento".
ALTER TABLE "funcionarios" ADD COLUMN IF NOT EXISTS "ferias_em_dia_ate" DATE;
UPDATE "funcionarios" SET "ferias_em_dia_ate" = DATE '2026-12-10' WHERE "ferias_em_dia_ate" IS NULL;
