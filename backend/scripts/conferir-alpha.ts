// Conferência temporária (só leitura) da união dos fornecedores Alpha Carnes
import { prisma } from "../src/config/database";
async function main() {
  const fs = await prisma.fornecedor.findMany({ where: { nome: { contains: "alpha", mode: "insensitive" } }, select: { nome: true } });
  console.log(`[CONF-ALPHA] fornecedores: ${fs.map((f) => f.nome).join(" | ") || "-"}`);
  const contas = await prisma.contaPagar.groupBy({ by: ["fornecedor", "status"], where: { fornecedor: { contains: "alpha", mode: "insensitive" } }, _count: true, _sum: { valor: true, valorPago: true } });
  for (const c of contas) console.log(`[CONF-ALPHA] ${c.fornecedor} ${c.status}: ${c._count} conta(s), valor ${c._sum.valor}, pago ${c._sum.valorPago}`);
}
main().catch((e) => console.log("[CONF-ALPHA] falhou", e instanceof Error ? e.message : e)).finally(() => prisma.$disconnect());
