-- Sangria geral do mês (um valor para o mês inteiro)
CREATE TABLE IF NOT EXISTS "sangrias_mensais" (
    "id" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "descricao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "sangrias_mensais_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "sangrias_mensais_mes_idx" ON "sangrias_mensais"("mes");
