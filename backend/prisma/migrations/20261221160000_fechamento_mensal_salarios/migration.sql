-- Fechamento mensal dos pagamentos dos funcionários (21/12/2026): só cria tabelas novas, não mexe em dados existentes.
CREATE TYPE "StatusFechamentoMes" AS ENUM ('ABERTO', 'FECHADO', 'REABERTO');

CREATE TABLE "fechamentos_mes" (
    "id" TEXT NOT NULL,
    "funcionario_id" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "status" "StatusFechamentoMes" NOT NULL DEFAULT 'ABERTO',
    "total_liquido" DECIMAL(12,2),
    "fechado_em" TIMESTAMP(3),
    "fechado_por_id" TEXT,
    "reaberto_em" TIMESTAMP(3),
    "reaberto_por_id" TEXT,
    "motivo_reabertura" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "fechamentos_mes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "anexos_fechamento" (
    "id" TEXT NOT NULL,
    "fechamento_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo_mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "dados" BYTEA NOT NULL,
    "total_no_envio" DECIMAL(12,2) NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "anexos_fechamento_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fechamentos_mes_funcionario_id_mes_key" ON "fechamentos_mes"("funcionario_id", "mes");
CREATE INDEX "anexos_fechamento_fechamento_id_idx" ON "anexos_fechamento"("fechamento_id");

ALTER TABLE "fechamentos_mes" ADD CONSTRAINT "fechamentos_mes_funcionario_id_fkey" FOREIGN KEY ("funcionario_id") REFERENCES "funcionarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anexos_fechamento" ADD CONSTRAINT "anexos_fechamento_fechamento_id_fkey" FOREIGN KEY ("fechamento_id") REFERENCES "fechamentos_mes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
