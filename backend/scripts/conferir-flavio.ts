// Conferência temporária (só leitura) depois do acerto do Flávio
import { prisma } from "../src/config/database";
const d = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : "-");
async function main() {
  const contas = await prisma.contaPagar.findMany({ where: { funcionarioId: { startsWith: "e140f042" }, vencimento: { gte: new Date("2026-11-28T00:00:00Z"), lte: new Date("2026-12-19T00:00:00Z") } }, orderBy: { vencimento: "asc" }, include: { descontos: true } });
  for (const c of contas) console.log(`[CONF-FLAVIO2] sab=${d(c.vencimento)} bruto=${c.salarioBruto} valor=${c.valor} pago=${c.valorPago} ${c.status} pgto=${d(c.dataPagamento)} descontos=${c.descontos.map((x) => Number(x.valor)).join("+") || "0"}`);
}
main().catch((e) => console.log("[CONF-FLAVIO2] falhou", e instanceof Error ? e.message : e)).finally(() => prisma.$disconnect());
