/**
 * Diagnóstico SÓ DE LEITURA (temporário): mostra no log da publicação as contas da
 * Distribuidora Franca e o histórico delas, para conferir o boleto 1/2 que sumiu do calendário.
 * Não altera nada e nunca derruba a publicação.
 */
import { prisma } from "../src/config/database";

const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "-");

async function main() {
  const contas = await prisma.contaPagar.findMany({
    where: { fornecedor: { contains: "franca", mode: "insensitive" } },
    orderBy: [{ dataLancamento: "asc" }, { vencimento: "asc" }],
  });
  console.log(`[DIAG-FRANCA] ${contas.length} conta(s)`);
  for (const c of contas) {
    console.log(
      `[DIAG-FRANCA] id=${c.id.slice(0, 8)} forn="${c.fornecedor}" desc="${c.descricao}" valor=${c.valor} pago=${c.valorPago} status=${c.status} lanc=${d(c.dataLancamento)} venc=${d(c.vencimento)} vencOrig=${d(c.vencimentoOriginal)} pgto=${d(c.dataPagamento)} grupo=${c.grupoBoleto?.slice(0, 8) ?? "-"} criado=${c.criadoEm.toISOString()}`
    );
  }
  const logs = await prisma.log.findMany({
    where: { detalhes: { contains: "franca", mode: "insensitive" } },
    orderBy: { criadoEm: "asc" },
    take: 60,
  });
  for (const l of logs) console.log(`[DIAG-FRANCA-LOG] ${l.criadoEm.toISOString()} ${l.acao} ${l.entidadeId?.slice(0, 8) ?? "-"} ${l.detalhes}`);
}

main()
  .catch((e) => console.log("[DIAG-FRANCA] falhou:", e instanceof Error ? e.message : e))
  .finally(() => prisma.$disconnect());
