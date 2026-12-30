-- Talão digital: marca os pedidos lançados pela aba Talões (só acrescenta, não apaga nada)
ALTER TABLE "pedidos" ADD COLUMN "talao" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "pedidos_talao_criado_em_idx" ON "pedidos"("talao", "criado_em");
