-- Pagamento extra de funcionário (caixinha, bônus, 13º, férias...): fica em Contas a Pagar, fora do salário do sábado
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "funcionario_extra_id" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "tipo_extra" TEXT;
CREATE INDEX IF NOT EXISTS "contas_pagar_funcionario_extra_id_idx" ON "contas_pagar"("funcionario_extra_id");
