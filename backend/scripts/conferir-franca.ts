// Conferência temporária (só leitura) da correção do boleto 1/2 da Franca
import { prisma } from "../src/config/database";
prisma.contaPagar
  .findMany({ where: { fornecedor: "DISTRIBUIDORA FRANCA", dataLancamento: new Date("2026-11-18T00:00:00Z") }, orderBy: { descricao: "asc" } })
  .then((cs) => cs.forEach((c) => console.log(`[CONF-FRANCA] ${c.descricao} status=${c.status} pago=${c.valorPago} venc=${c.vencimento.toISOString().slice(0, 10)} pgto=${c.dataPagamento?.toISOString() ?? "-"}`)))
  .catch((e) => console.log("[CONF-FRANCA] falhou", e instanceof Error ? e.message : e))
  .finally(() => prisma.$disconnect());
