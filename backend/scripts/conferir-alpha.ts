// Conferência temporária (só leitura) da união dos fornecedores Alpha/Alfha Carnes
import { prisma } from "../src/config/database";
async function main() {
  const filtro = { OR: ["alpha", "alfha", "alfa"].map((t) => ({ contains: t, mode: "insensitive" as const })) };
  const fs = await prisma.fornecedor.findMany({ where: { OR: filtro.OR.map((n) => ({ nome: n })) }, select: { nome: true } });
  console.log(`[CONF-ALPHA] fornecedores: ${fs.map((f) => f.nome).join(" | ") || "-"}`);
  const contas = await prisma.contaPagar.groupBy({ by: ["fornecedor", "status"], where: { OR: filtro.OR.map((n) => ({ fornecedor: n })) }, _count: true, _sum: { valor: true, valorPago: true } });
  for (const c of contas) console.log(`[CONF-ALPHA] ${c.fornecedor} ${c.status}: ${c._count} conta(s), valor ${c._sum.valor}, pago ${c._sum.valorPago}`);
}
main().catch((e) => console.log("[CONF-ALPHA] falhou", e instanceof Error ? e.message : e)).finally(() => prisma.$disconnect());
