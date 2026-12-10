// Conferência temporária (só leitura) dos salários e descontos do Flávio
import { prisma } from "../src/config/database";
const d = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : "-");
async function main() {
  console.log("[CONF-FLAVIO] inicio");
  const fs = await prisma.funcionario.findMany({ where: { OR: [{ nome: { contains: "martins de oliveira", mode: "insensitive" } }, { nome: { contains: "flávio", mode: "insensitive" } }, { nome: { contains: "flavio", mode: "insensitive" } }] }, select: { id: true, nome: true, salario: true } });
  for (const f of fs) {
    console.log(`[CONF-FLAVIO] func ${f.id.slice(0, 8)} "${f.nome}" salario=${f.salario}`);
    const contas = await prisma.contaPagar.findMany({ where: { funcionarioId: f.id, vencimento: { gte: new Date("2026-11-20T00:00:00Z") } }, orderBy: { vencimento: "asc" }, include: { descontos: true } });
    for (const c of contas) {
      console.log(`[CONF-FLAVIO] conta ${c.id.slice(0, 8)} sab=${d(c.vencimento)} bruto=${c.salarioBruto} valor=${c.valor} pago=${c.valorPago} status=${c.status} pgto=${d(c.dataPagamento)} forma=${c.formaPagamento ?? "-"} obs=${c.observacoes ?? "-"}`);
      for (const x of c.descontos) console.log(`[CONF-FLAVIO]   desc ${x.id.slice(0, 8)} grupo=${x.grupoId.slice(0, 8)} ${x.tipo} dia=${d(x.data)} valor=${x.valor} "${x.descricao ?? ""}" criado=${x.criadoEm.toISOString()}`);
    }
    const soltos = await prisma.descontoFuncionario.findMany({ where: { funcionarioId: f.id, contaPagarId: null } });
    for (const x of soltos) console.log(`[CONF-FLAVIO]   desc-sem-conta ${x.id.slice(0, 8)} ${x.tipo} dia=${d(x.data)} valor=${x.valor}`);
    const logs = await prisma.log.findMany({ where: { detalhes: { contains: f.nome.split(" ")[0], mode: "insensitive" }, criadoEm: { gte: new Date("2026-11-28T00:00:00Z") } }, orderBy: { criadoEm: "asc" }, take: 40 });
    for (const l of logs) console.log(`[CONF-FLAVIO-LOG] ${l.criadoEm.toISOString()} ${l.acao} ${l.detalhes}`);
  }
}
main().catch((e) => console.log("[CONF-FLAVIO] falhou", e instanceof Error ? e.message : e)).finally(() => prisma.$disconnect());
