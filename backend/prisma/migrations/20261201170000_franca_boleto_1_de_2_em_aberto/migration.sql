-- Correção pedida pelo dono em 01/12/2026: o boleto 1/2 da DISTRIBUIDORA FRANCA lançado em 18/11
-- (R$ 6.669,08) foi lançado com vencimento 21/11 e marcado como pago em 23/11 por engano.
-- Ele NÃO foi pago e vence em 01/12/2026. O boleto 2/2 continua em 02/12/2026.
-- Só mexe nessa conta (confere fornecedor, descrição, valor, data de lançamento e situação). Nada é apagado.

UPDATE "contas_pagar"
SET "status" = 'PENDENTE',
    "valor_pago" = 0,
    "data_pagamento" = NULL,
    "forma_pagamento" = NULL,
    "juros" = 0,
    "vencimento" = '2026-12-01 00:00:00',
    "vencimento_original" = NULL
WHERE "id" LIKE 'aed777ac%'
  AND "fornecedor" = 'DISTRIBUIDORA FRANCA'
  AND "descricao" = 'MERCADORIA (boleto 1/2)'
  AND "valor" = 6669.08
  AND "data_lancamento"::date = '2026-11-18'
  AND "status" = 'PAGO';

-- Garante a parte 2 em 02/12 (já está assim; não muda nada se ainda estiver em aberto)
UPDATE "contas_pagar"
SET "vencimento" = '2026-12-02 00:00:00', "vencimento_original" = NULL
WHERE "id" LIKE 'f7f5b1aa%'
  AND "fornecedor" = 'DISTRIBUIDORA FRANCA'
  AND "descricao" = 'MERCADORIA (boleto 2/2)'
  AND "valor" = 6669.08
  AND "status" IN ('PENDENTE', 'VENCIDO');

-- Registro no histórico de atividades
INSERT INTO "logs" ("id", "usuario_id", "acao", "entidade", "entidade_id", "detalhes", "criado_em")
SELECT gen_random_uuid()::text, l."usuario_id", 'ALTEROU_CONTA_PAGAR', 'conta_pagar', l."entidade_id",
       'Correção: boleto 1/2 da DISTRIBUIDORA FRANCA (R$ 6.669,08, lançado em 18/11) voltou para em aberto (o pagamento de 23/11 foi registrado por engano) e o vencimento passou de 21/11 para 01/12/2026. O boleto 2/2 segue em 02/12/2026.',
       NOW()
FROM "logs" l
WHERE l."acao" = 'PAGOU_CONTA_PAGAR' AND l."entidade_id" LIKE 'aed777ac%'
ORDER BY l."criado_em" DESC
LIMIT 1;
