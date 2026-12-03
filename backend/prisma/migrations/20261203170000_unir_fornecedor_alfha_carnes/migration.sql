-- AUTORIZADO PELO DONO: APAGA DADOS
-- Pedido do dono em 03/12/2026: o cadastro "ALFHA CARNES" (escrito com F e H) é a mesma empresa que "ALPHA CARNES LTDA".
-- 1) Todas as contas/boletos dele (pagos e em aberto) passam para o "ALPHA CARNES LTDA".
--    Só o nome do fornecedor muda: valores, vencimentos, datas e formas de pagamento, juros e anexos ficam iguais.
-- 2) Depois apaga SÓ o cadastro repetido (nenhuma conta é apagada).
-- Nada acontece se o "ALPHA CARNES LTDA" não existir.

UPDATE "contas_pagar"
SET "fornecedor" = (SELECT "nome" FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.') ORDER BY "nome" LIMIT 1)
WHERE upper(btrim("fornecedor")) IN ('ALFHA CARNES', 'ALFA CARNES', 'ALPHA CARNES')
  AND EXISTS (SELECT 1 FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.'));

INSERT INTO "logs" ("id", "usuario_id", "acao", "entidade", "entidade_id", "detalhes", "criado_em")
SELECT gen_random_uuid()::text, u."id", 'ALTEROU_FORNECEDOR', 'fornecedor', f."id",
       'Fornecedores unidos a pedido do dono: os boletos e o histórico do "ALFHA CARNES" (cadastro repetido) passaram para o "' || f."nome" || '"; o cadastro "ALFHA CARNES" foi excluído. Valores e datas não mudaram.',
       NOW()
FROM "fornecedores" f
CROSS JOIN LATERAL (SELECT "id" FROM "usuarios" WHERE "papel" = 'ADMINISTRATIVO' ORDER BY "criado_em" LIMIT 1) u
WHERE upper(btrim(f."nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.')
  AND EXISTS (SELECT 1 FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALFHA CARNES', 'ALFA CARNES', 'ALPHA CARNES'))
LIMIT 1;

DELETE FROM "fornecedores"
WHERE upper(btrim("nome")) IN ('ALFHA CARNES', 'ALFA CARNES', 'ALPHA CARNES')
  AND EXISTS (SELECT 1 FROM "fornecedores" WHERE upper(btrim("nome")) IN ('ALPHA CARNES LTDA', 'ALPHA CARNES LTDA.'))
  AND NOT EXISTS (SELECT 1 FROM "contas_pagar" WHERE upper(btrim("fornecedor")) IN ('ALFHA CARNES', 'ALFA CARNES', 'ALPHA CARNES'));
