-- AUTORIZADO PELO DONO: APAGA DADOS
-- Pedido do dono em 03/12/2026: "Alpha Carnes" foi cadastrado repetido; é a mesma empresa que "Alpha Carnes LTDA".
-- 1) Todos os boletos/contas (abertos e pagos) do "Alpha Carnes" passam para o "Alpha Carnes LTDA".
--    Só o nome do fornecedor muda: valores, vencimentos, pagamentos, juros, datas e anexos ficam iguais
--    (o Fechamento de Caixa e as contas pagas não mudam).
-- 2) Depois apaga SÓ o cadastro do fornecedor "Alpha Carnes" (nenhuma conta é apagada).
-- Nada acontece se o "Alpha Carnes LTDA" não existir.

UPDATE "contas_pagar"
SET "fornecedor" = (SELECT "nome" FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.') ORDER BY "nome" LIMIT 1)
WHERE upper(btrim("fornecedor")) = 'ALPHA CARNES'
  AND EXISTS (SELECT 1 FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.'));

INSERT INTO "logs" ("id", "usuario_id", "acao", "entidade", "entidade_id", "detalhes", "criado_em")
SELECT gen_random_uuid()::text, u."id", 'ALTEROU_FORNECEDOR', 'fornecedor', f."id",
       'Fornecedores unidos a pedido do dono: os boletos e o histórico do "Alpha Carnes" (cadastro repetido) passaram para o "' || f."nome" || '"; o cadastro "Alpha Carnes" foi excluído. Valores e datas não mudaram.',
       NOW()
FROM "fornecedores" f
CROSS JOIN LATERAL (SELECT "id" FROM "usuarios" WHERE "papel" = 'ADMINISTRATIVO' ORDER BY "criado_em" LIMIT 1) u
WHERE upper(btrim(f."nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.')
  AND EXISTS (SELECT 1 FROM "fornecedores" WHERE upper(btrim("nome")) = 'ALPHA CARNES')
LIMIT 1;

DELETE FROM "fornecedores"
WHERE upper(btrim("nome")) = 'ALPHA CARNES'
  AND EXISTS (SELECT 1 FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.'))
  AND NOT EXISTS (SELECT 1 FROM "contas_pagar" WHERE upper(btrim("fornecedor")) = 'ALPHA CARNES');
