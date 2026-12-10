-- AUTORIZADO PELO DONO: APAGA DADOS
-- Acerto pedido pelo dono em 10/12/2026 — Flávio Martins de Oliveira Júnior:
-- * sábado 05/12: salário R$ 1.200 − R$ 665,50 (479 que passaram da semana anterior + 16,50 + 170) = recebeu R$ 534,50
-- * sábado 12/12: sem descontos, R$ 1.200 a pagar
-- * os 6 vales que estavam no 05/12 (30, 200, 60, 80, 29 e 801 = R$ 1.200) eram da semana anterior, já acertada: saem do 05/12
-- Só mexe nas linhas exatas conferidas antes (funcionário e,140f042…; contas ab3c9eff… e 423c0a9e…).

-- 1) Tira do 05/12 os 6 vales da semana anterior
DELETE FROM "descontos_funcionarios"
WHERE "funcionario_id" LIKE 'e140f042%'
  AND "conta_pagar_id" LIKE 'ab3c9eff%'
  AND ("id" LIKE '4efb56a4%' OR "id" LIKE 'b0e69732%' OR "id" LIKE '717640e0%'
    OR "id" LIKE '5d0453d3%' OR "id" LIKE 'b7bb9f3a%' OR "id" LIKE 'fd216b88%');

-- 2) Passa os descontos do 12/12 (479 + 16,50 + 170) para o 05/12
UPDATE "descontos_funcionarios"
SET "conta_pagar_id" = (SELECT "id" FROM "contas_pagar" WHERE "id" LIKE 'ab3c9eff%' AND "funcionario_id" LIKE 'e140f042%')
WHERE "funcionario_id" LIKE 'e140f042%'
  AND "conta_pagar_id" LIKE '423c0a9e%'
  AND ("id" LIKE '587c7530%' OR "id" LIKE 'a4850f62%' OR "id" LIKE '01e0ce74%');

-- 3) Sábado 05/12: recebeu R$ 534,50
UPDATE "contas_pagar"
SET "salario_bruto" = 1200,
    "valor" = 534.50,
    "valor_pago" = 534.50,
    "status" = 'PAGO',
    "data_pagamento" = '2026-12-05 15:00:00',
    "observacoes" = NULL,
    "descricao" = 'Salário do sábado 05/12 — salário R$ 1200,00 − descontos R$ 665,50'
WHERE "id" LIKE 'ab3c9eff%' AND "funcionario_id" LIKE 'e140f042%';

-- 4) Sábado 12/12: salário cheio, sem descontos
UPDATE "contas_pagar"
SET "salario_bruto" = 1200,
    "valor" = 1200,
    "descricao" = 'Salário do sábado 12/12'
WHERE "id" LIKE '423c0a9e%' AND "funcionario_id" LIKE 'e140f042%' AND "status" = 'PENDENTE';
